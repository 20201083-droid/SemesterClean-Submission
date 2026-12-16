import zipfile

import pymupdf
from docx import Document

MAX_TEXT = 2_000_000


def extract(path, kind):
    if kind in {'DOCX','PPTX','XLSX'}:
        with zipfile.ZipFile(path) as archive:
            if len(archive.infolist())>10000 or sum(i.file_size for i in archive.infolist())>100_000_000:
                raise ValueError('Office 압축 해제 크기 제한을 초과했습니다.')
    if kind == "PDF":
        with pymupdf.open(path) as doc:
            if doc.needs_pass:
                return "", "password_required", "암호화된 PDF입니다. 암호 해제 후 등록하세요."
            if len(doc) > 1000:
                raise ValueError("PDF는 최대 1,000쪽까지 지원합니다.")
            parts = []
            length = 0
            for page in doc:
                part = page.get_text()
                length += len(part)
                if length > MAX_TEXT:
                    raise ValueError("추출 본문은 최대 200만 자까지 지원합니다.")
                parts.append(part)
            text = "\n".join(parts)
    elif kind == 'PPTX':
        from pptx import Presentation
        presentation=Presentation(path)
        text='\n'.join(shape.text for slide in presentation.slides for shape in slide.shapes if shape.has_text_frame)
    elif kind == 'XLSX':
        from openpyxl import load_workbook
        book=load_workbook(path,read_only=True,data_only=True,keep_links=False)
        parts=[];length=0
        try:
            for sheet in book:
                parts.append(sheet.title)
                for row in sheet.iter_rows(values_only=True):
                    line='\t'.join(str(c) for c in row if c is not None)
                    length+=len(line)
                    if length>MAX_TEXT:raise ValueError('시트 본문 제한을 초과했습니다.')
                    parts.append(line)
            text='\n'.join(parts)
        finally:book.close()
    elif kind in {'PNG','JPG','JPEG'}:
        from PIL import Image
        with Image.open(path) as image:image.verify()
        return '', 'no_text', '이미지는 보관했습니다. OCR은 미구현이므로 텍스트 분석은 실행하지 않았습니다.'
    elif kind == "DOCX":
        with zipfile.ZipFile(path) as archive:
            if len(archive.infolist()) > 10000 or sum(i.file_size for i in archive.infolist()) > 100_000_000:
                raise ValueError("DOCX 압축 해제 크기 제한을 초과했습니다.")
        doc = Document(path)
        text = "\n".join([p.text for p in doc.paragraphs] + ["\t".join(c.text for c in r.cells) for t in doc.tables for r in t.rows])
    else:
        raw = path.read_bytes()
        if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
            text = raw.decode("utf-16")
        else:
            try:
                text = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = raw.decode("cp949")
        if "\x00" in text:
            raise ValueError("텍스트 파일에 바이너리 데이터가 있습니다.")
    if len(text) > MAX_TEXT:
        raise ValueError("추출 본문은 최대 200만 자까지 지원합니다.")
    text = text.replace("\x00", "").strip()
    if not text:
        return "", "no_text", "본문을 확보하지 못했습니다. 이미지 PDF의 OCR은 아직 지원하지 않습니다."
    return text, "ready", ""
