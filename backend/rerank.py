"""Local query/passage cross-encoder. Downloads only through the explicit CLI."""
import json
import os
from pathlib import Path
import threading

import numpy as np

REPO = 'cross-encoder/mmarco-mMiniLMv2-L12-H384-v1'
REVISION = '1427fd652930e4ba29e8149678df786c240d8825'
MODEL_KEY = REPO + '@' + REVISION + ':quint8-avx2:pair512-v1'
MODEL_DIR = Path(__file__).resolve().parents[1] / 'local-data/models/mmarco-reranker'
_models = {}
_guard = threading.Lock()


class Model:
    def __init__(self, path):
        self.path = path
        self.session = None
        self.lock = threading.RLock()

    def load(self):
        if self.session is not None:
            return
        manifest = json.loads((self.path / 'manifest.json').read_text(encoding='utf-8'))
        if manifest['model_key'] != MODEL_KEY:
            raise ValueError('reranker version')
        import onnxruntime as ort
        from tokenizers import Tokenizer
        tokenizer = Tokenizer.from_file(str(self.path / 'tokenizer.json'))
        tokenizer.enable_truncation(max_length=512)
        tokenizer.enable_padding(pad_id=1, pad_token='<pad>')
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        session = ort.InferenceSession(str(self.path / 'model_int8.onnx'), sess_options=options, providers=['CPUExecutionProvider'])
        self.tokenizer, self.session = tokenizer, session

    def score(self, question, passages):
        with self.lock:
            self.load()
            scores = []
            for start in range(0, len(passages), 4):
                tokens = self.tokenizer.encode_batch([(question, p) for p in passages[start:start + 4]])
                values = {'input_ids': np.array([t.ids for t in tokens], dtype=np.int64),
                          'attention_mask': np.array([t.attention_mask for t in tokens], dtype=np.int64)}
                output = self.session.run(None, {i.name: values[i.name] for i in self.session.get_inputs()})[0].reshape(-1)
                if len(output) != len(tokens) or not np.isfinite(output).all():
                    raise ValueError('invalid reranker output')
                scores.extend(float(s) for s in output)
            return scores


class Reranker:
    def __init__(self):
        path = Path(os.environ.get('SEMESTERCLEAN_RERANK_MODEL_DIR', MODEL_DIR)).resolve()
        with _guard:
            if path not in _models:
                _models[path] = Model(path)
            self.model = _models[path]

    def warm(self):
        with self.model.lock:
            self.model.load()

    def status(self):
        return {'model': REPO, 'revision': REVISION, 'local_only': True,
                'installed': all((self.model.path / f).is_file() for f in ('manifest.json', 'model_int8.onnx', 'tokenizer.json'))}

    def score(self, question, documents):
        # Verify the matched chunk, not the start of an arbitrarily long document.
        return self.model.score(question, [d['filename'][:240] + '\n' + d.get('excerpt', '')[:600] for d in documents])


def download():
    import shutil
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    from huggingface_hub import hf_hub_download
    target = Path(os.environ.get('SEMESTERCLEAN_RERANK_MODEL_DIR', MODEL_DIR))
    target.mkdir(parents=True, exist_ok=True)
    for filename, local in [('tokenizer.json', 'tokenizer.json'), ('onnx/model_quint8_avx2.onnx', 'model_int8.onnx')]:
        source = hf_hub_download(REPO, filename, revision=REVISION)
        shutil.copyfile(source, target / local)
    (target / 'manifest.json').write_text(json.dumps({'model_key': MODEL_KEY}), encoding='utf-8')
    print('Local relevance model ready.')


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--download', action='store_true', required=True)
    parser.parse_args()
    download()
