from fastapi.testclient import TestClient
from pptx import Presentation
from openpyxl import Workbook
from PIL import Image
from backend.app import create_app


def test_real_office_and_image(tmp_path):
    slides=Presentation();slide=slides.slides.add_slide(slides.slide_layouts[1]);slide.shapes.title.text='발표내용고유검증'
    slides.save(tmp_path/'slides.pptx')
    book=Workbook();book.active.append(['예산금액고유검증',150000]);book.save(tmp_path/'sheet.xlsx')
    Image.new('RGB',(20,20),'white').save(tmp_path/'picture.png')
    with TestClient(create_app(tmp_path/'data')) as c:
        for filename,query in [('slides.pptx','발표내용고유검증'),('sheet.xlsx','예산금액고유검증')]:
            file=tmp_path/filename
            with file.open('rb') as stream:d=c.post('/api/documents',files={'file':(filename,stream)}).json()['document']
            assert d['status']=='ready'
            assert c.get('/api/documents',params={'q':query}).json()['total']==1
        file=tmp_path/'picture.png'
        with file.open('rb') as stream:d=c.post('/api/documents',files={'file':(file.name,stream)}).json()['document']
        assert d['status']=='no_text' and 'OCR' in d['error']
        assert c.get(d['original_url']).content==file.read_bytes()
