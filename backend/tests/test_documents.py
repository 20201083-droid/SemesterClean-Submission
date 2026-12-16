import hashlib
import sqlite3
from io import BytesIO

import pymupdf
import pytest
from docx import Document
from fastapi.testclient import TestClient

from backend.app import create_app


def fixtures(tmp_path):
    text = "데이터베이스 보안의 핵심은 기밀성, 무결성, 가용성이다. 고유검증문구MVP2026"
    (tmp_path / "source.txt").write_text(text, encoding="utf-8")
    (tmp_path / "source.md").write_text("# 자료\n" + text, encoding="utf-8")
    doc = Document()
    doc.add_paragraph(text)
    doc.add_table(rows=1, cols=1).cell(0, 0).text = "표안의검증문장"
    doc.save(tmp_path / "source.docx")
    with pymupdf.open() as pdf:
        pdf.new_page().insert_textbox(pymupdf.Rect(30,30,560,600), text, fontname="korea")
        pdf.save(tmp_path / "source.pdf")
    return text


@pytest.mark.parametrize("kind,query", [("txt", "기밀성"), ("md", "무결성"), ("docx", "표안의검증문장"), ("pdf", "기밀성")])
def test_real_files_search_original_and_restart(tmp_path, kind, query):
    text = fixtures(tmp_path)
    source = tmp_path / ("source." + kind)
    original = source.read_bytes()
    root = tmp_path / "data"
    with TestClient(create_app(root)) as client:
        with source.open("rb") as stream:
            response = client.post("/api/documents", files={"file": (source.name, stream)})
        assert response.status_code == 200
        doc = response.json()["document"]
        assert doc["status"] == "ready"
        assert query in doc["content"]
        if kind == "txt":
            assert doc["content"] == text
        assert doc["sha256"] == hashlib.sha256(original).hexdigest()
        assert client.get("/api/documents", params={"q": query}).json()["total"] == 1
        assert client.get(doc["original_url"]).content == original
        assert client.patch(f"/api/documents/{doc['id']}/note", json={"note": "저장한메모MVP"}).status_code == 200
        assert client.get("/api/documents", params={"q": "저장한메모MVP"}).json()["total"] == 1
        duplicate = client.post("/api/documents", files={"file": (source.name, original)}).json()
        assert duplicate["duplicate"] and duplicate["document"]["id"] == doc["id"]
    with TestClient(create_app(root)) as client:
        assert client.get(f"/api/documents/{doc['id']}").json()["note"] == "저장한메모MVP"
        assert client.get("/api/documents", params={"q": query}).json()["total"] == 1
    with sqlite3.connect(root / "semesterclean.sqlite3") as db:
        assert db.execute("select content from documents").fetchone()[0] == doc["content"]
    assert source.read_bytes() == original
    assert len(list((root / "originals").iterdir())) == 1


def test_errors_encodings_paging_and_paths(tmp_path):
    with TestClient(create_app(tmp_path / "data")) as client:
        assert client.post("/api/documents", files={"file": ("run.exe", b"MZ")}).status_code == 415
        assert client.post("/api/documents", files={"file": ("x:evil.txt", b"bad")}).status_code == 400
        assert client.post("/api/documents", files={"file": ("x.txt", b"x")}, headers={"Origin": "https://evil.example"}).status_code == 403
        assert client.get("/api/documents/not-a-uuid/original").status_code == 404
        assert client.get("/api/documents/..%2F..%2Fsecrets/original").status_code == 404
        for encoding in ("cp949", "utf-16"):
            r = client.post("/api/documents", files={"file": (encoding + ".txt", "한국어실제문서".encode(encoding))}).json()
            assert r["document"]["content"] == "한국어실제문서"
        r = client.post("/api/documents", files={"file": ("corrupt.pdf", b"not a pdf")}).json()
        assert r["document"]["status"] == "failed"
        with pymupdf.open() as pdf:
            pdf.new_page()
            empty = pdf.tobytes()
            encrypted = pdf.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw="owner", user_pw="secret")
        assert client.post("/api/documents", files={"file": ("scan.pdf", empty)}).json()["document"]["status"] == "no_text"
        assert client.post("/api/documents", files={"file": ("locked.pdf", encrypted)}).json()["document"]["status"] == "password_required"
        assert client.post("/api/documents", files={"file": ("empty.md", b"")}).json()["document"]["status"] == "no_text"
        assert client.get("/api/documents", params={"limit": 1}).json()["total"] > 1
        assert client.get("/api/documents", params={"q": '" OR * % _'}).status_code == 200
        assert client.get("/api/documents", params={"q": "한국"}).json()["total"] == 2


def test_original_path_boundary_and_size_limit(tmp_path, monkeypatch):
    root = tmp_path / "data"
    with TestClient(create_app(root)) as client:
        doc = client.post("/api/documents", files={"file": ("safe.txt", b"original bytes")}).json()["document"]
        outside = tmp_path / "outside.txt"
        outside.write_text("must not return")
        with sqlite3.connect(root / "semesterclean.sqlite3") as db:
            db.execute("UPDATE documents SET stored_name=? WHERE id=?", ("../../outside.txt", doc["id"]))
        assert client.get(doc["original_url"]).status_code == 403
        from backend import documents
        monkeypatch.setattr(documents, "MAX_BYTES", 10)
        assert client.post("/api/documents", files={"file": ("large.txt", b"x" * 11)}).status_code == 413
        assert not list((root / "originals").glob("*.part"))
