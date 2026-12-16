"""Offline CPU embeddings; only the explicit --download command uses the network."""
import hashlib
import json
import os
import threading
from pathlib import Path
import numpy as np
from fastapi import APIRouter, Request
from .app import connect

REPO='Xenova/multilingual-e5-small'
REVISION='761b726dd34fb83930e26aab4e9ac3899aa1fa78'
MODEL_DIR=Path(__file__).resolve().parents[1]/'local-data/models/multilingual-e5-small'
MODEL_KEY=REPO+'@'+REVISION+':int8:mean:l2:384:chars600-overlap100-v1'
router=APIRouter(prefix='/api/semantic')
_encoders={}
_encoder_guard=threading.Lock()


def chunks(text):
    start=0
    while start<len(text):
        end=min(start+600,len(text))
        if end<len(text):
            cut=max(text.rfind('\n',start+300,end),text.rfind('. ',start+300,end))
            if cut>start:end=cut+1
        if text[start:end].strip():yield start,end,text[start:end]
        if end==len(text):break
        start=end-100


def digest(filename,content):return hashlib.sha256((filename+'\0'+content).encode()).hexdigest()


class Encoder:
    def __init__(self):
        self.path=Path(os.environ.get('SEMESTERCLEAN_MODEL_DIR',MODEL_DIR))
        self.session=None
        self.lock=threading.RLock()
    def load(self):
        with self.lock:self._load()
    def _load(self):
        if self.session is not None:return
        manifest=json.loads((self.path/'manifest.json').read_text(encoding='utf-8'))
        if manifest['model_key']!=MODEL_KEY:raise RuntimeError('모델 버전이 다릅니다. 모델을 다시 설치하세요.')
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.tokenizer=Tokenizer.from_file(str(self.path/'tokenizer.json'))
        self.tokenizer.enable_truncation(max_length=512)
        self.tokenizer.enable_padding(pad_id=1,pad_token='<pad>')
        opts=ort.SessionOptions();opts.intra_op_num_threads=2;opts.inter_op_num_threads=1
        self.session=ort.InferenceSession(str(self.path/'model_int8.onnx'),sess_options=opts,providers=['CPUExecutionProvider'])
    def encode(self,texts,query=False):
        with self.lock:
            self.load()
            tokens=self.tokenizer.encode_batch([('query: ' if query else 'passage: ')+text for text in texts])
            inputs={'input_ids':np.array([t.ids for t in tokens],dtype=np.int64),'attention_mask':np.array([t.attention_mask for t in tokens],dtype=np.int64),'token_type_ids':np.array([t.type_ids for t in tokens],dtype=np.int64)}
            output=self.session.run(None,{i.name:inputs[i.name] for i in self.session.get_inputs()})[0]
            mask=inputs['attention_mask'][...,None]
            vectors=(output*mask).sum(axis=1)/np.maximum(mask.sum(axis=1),1)
            vectors=vectors/np.maximum(np.linalg.norm(vectors,axis=1,keepdims=True),1e-12)
            if vectors.shape[1]!=384:raise RuntimeError('벡터 차원이 맞지 않습니다.')
            return vectors.astype(np.float32)


class Index:
    def __init__(self,app):
        self.app=app
        path=str(Path(os.environ.get('SEMESTERCLEAN_MODEL_DIR',MODEL_DIR)).resolve())
        with _encoder_guard:
            if path not in _encoders:_encoders[path]=Encoder()
            self.encoder=_encoders[path]
        self.error='';self.busy=None;self.progress=0
        with connect(app) as db:
            db.executescript('''
            CREATE TABLE IF NOT EXISTS semantic_docs(doc_id TEXT PRIMARY KEY,hash TEXT,model_key TEXT,state TEXT,error TEXT);
            CREATE TABLE IF NOT EXISTS semantic_chunks(doc_id TEXT,n INTEGER,start INTEGER,end INTEGER,text TEXT,vector BLOB,model_key TEXT,PRIMARY KEY(doc_id,n));
            CREATE TRIGGER IF NOT EXISTS semantic_delete AFTER DELETE ON documents BEGIN
              DELETE FROM semantic_chunks WHERE doc_id=old.id; DELETE FROM semantic_docs WHERE doc_id=old.id;
            END;
            CREATE TRIGGER IF NOT EXISTS semantic_invalidate AFTER UPDATE OF content,filename ON documents WHEN old.content!=new.content OR old.filename!=new.filename BEGIN
              DELETE FROM semantic_chunks WHERE doc_id=old.id; DELETE FROM semantic_docs WHERE doc_id=old.id;
            END;
            ''')
    def once(self,stop):
        self.encoder.load()
        with connect(self.app) as db:
            doc=db.execute("SELECT d.id,d.filename,d.content FROM documents d LEFT JOIN semantic_docs s ON s.doc_id=d.id WHERE d.status='ready' AND (s.doc_id IS NULL OR s.model_key!=?) ORDER BY d.created LIMIT 1",(MODEL_KEY,)).fetchone()
        if not doc:return False
        key=digest(doc['filename'],doc['content']);parts=list(chunks(doc['content']));encoded=[]
        self.busy=doc['id'];self.progress=0
        try:
            for i in range(0,len(parts),8):
                if stop.is_set():return False
                vectors=self.encoder.encode([p[2] for p in parts[i:i+8]])
                encoded.extend(v.tobytes() for v in vectors);self.progress=i+len(vectors)
            with connect(self.app) as db:
                current=db.execute('SELECT filename,content,status FROM documents WHERE id=?',(doc['id'],)).fetchone()
                if not current or current['status']!='ready' or digest(current['filename'],current['content'])!=key:return True
                db.execute('DELETE FROM semantic_chunks WHERE doc_id=?',(doc['id'],))
                db.executemany('INSERT INTO semantic_chunks VALUES(?,?,?,?,?,?,?)',[(doc['id'],i,*part,encoded[i],MODEL_KEY) for i,part in enumerate(parts)])
                db.execute("INSERT OR REPLACE INTO semantic_docs VALUES(?,?,?,'ready','')",(doc['id'],key,MODEL_KEY))
        except Exception as exc:
            with connect(self.app) as db:
                current=db.execute('SELECT filename,content FROM documents WHERE id=?',(doc['id'],)).fetchone()
                if current and digest(current['filename'],current['content'])==key:
                    db.execute("INSERT OR REPLACE INTO semantic_docs VALUES(?,?,?,'failed',?)",(doc['id'],key,MODEL_KEY,str(exc)[:300]))
            self.error='일부 문서 색인 실패. 상태를 확인하고 다시 색인하세요.'
        finally:self.busy=None
        return True
    def run(self,stop):
        while not stop.is_set():
            try:
                if not self.once(stop):stop.wait(2)
                else:self.error=''
            except Exception:
                self.error='로컬 모델 설치 또는 실행 오류. 키워드 검색은 계속 사용할 수 있습니다.'
                stop.wait(3)
    def status(self):
        with connect(self.app) as db:
            total=db.execute("SELECT count(*) FROM documents WHERE status='ready'").fetchone()[0]
            indexed=db.execute("SELECT count(*) FROM semantic_docs s JOIN documents d ON d.id=s.doc_id WHERE s.model_key=? AND s.state='ready' AND d.status='ready'",(MODEL_KEY,)).fetchone()[0]
            failures=[dict(r) for r in db.execute("SELECT doc_id,error FROM semantic_docs WHERE state='failed' AND model_key=?",(MODEL_KEY,))]
        return {'model':REPO,'revision':REVISION,'model_key':MODEL_KEY,'dimension':384,'installed':(self.encoder.path/'manifest.json').exists(),'total':total,'indexed':indexed,'pending':total-indexed,'failures':failures,'indexing':bool(self.busy),'chunks_processed':self.progress,'error':self.error,'local_only':True}
    def search(self,q,kind='',category=''):
        vector=self.encoder.encode([q],query=True)[0]
        best={}
        with connect(self.app) as db:
            cursor=db.execute("SELECT c.*,d.filename,d.type,d.source,d.source_path,d.source_url,d.stored_name,d.category,d.status,d.created FROM semantic_chunks c JOIN documents d ON d.id=c.doc_id JOIN semantic_docs s ON s.doc_id=c.doc_id WHERE d.status='ready' AND c.model_key=? AND s.model_key=? AND s.state='ready' AND (?='' OR d.type=?) AND (?='' OR COALESCE(NULLIF(d.category,''),'미분류')=?)",(MODEL_KEY,MODEL_KEY,kind,kind,category,category))
            while rows:=cursor.fetchmany(256):
                arrays=[]
                for row in rows:
                    try:
                        v=np.frombuffer(row['vector'],dtype=np.float32)
                        if v.shape!=(384,) or not np.isfinite(v).all():raise ValueError('vector')
                        arrays.append(v)
                    except ValueError:
                        db.execute("UPDATE semantic_docs SET state='failed',error='색인 벡터 형식/차원 오류. 실패 재시도를 실행하세요.' WHERE doc_id=?",(row['doc_id'],))
                        # Persist the failure before raising through the transaction context.
                        db.commit()
                        raise RuntimeError('색인 벡터 형식/차원 오류')
                scores=np.stack(arrays)@vector
                for row,score in zip(rows,scores):
                    d=dict(row);ident=d.pop('doc_id');d.pop('vector');d.update(id=ident,semantic_score=float(score),excerpt=d['text'],original_url=f'/api/documents/{ident}/original')
                    if ident not in best or score>best[ident]['semantic_score']:best[ident]=d
        return sorted(best.values(),key=lambda d:d['semantic_score'],reverse=True)


@router.get('/status')
def status(request:Request):
    return {**request.app.state.semantic.status(), 'relevance': request.app.state.reranker.status()}


@router.post('/retry')
def retry(request:Request):
    with connect(request.app) as db:db.execute("DELETE FROM semantic_docs WHERE state='failed'")
    return {'retry_queued':True}


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser();parser.add_argument('--download',action='store_true');args=parser.parse_args()
    if args.download:
        os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
        from huggingface_hub import hf_hub_download
        target=Path(os.environ.get('SEMESTERCLEAN_MODEL_DIR',MODEL_DIR));target.mkdir(parents=True,exist_ok=True)
        for filename in ['tokenizer.json','onnx/model_int8.onnx']:
            path=hf_hub_download(REPO,filename,revision=REVISION)
            import shutil
            shutil.copyfile(path,target/Path(filename).name)
        (target/'manifest.json').write_text(json.dumps({'model_key':MODEL_KEY}),encoding='utf-8')
        print('Local model ready:',target)
