import os, re, sqlite3, logging, base64
from flask import Flask, render_template, request, jsonify, g
from google import genai
from google.genai import types

ROOT = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("JARVIS_DB_PATH", os.path.join(ROOT, "jarvis_memory.db"))
DEFAULT_MODEL = "gemini-3.8-flash"
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 6 * 1024 * 1024
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("jarvis")

SYSTEM = """Ты J.A.R.V.I.S. — дружелюбный, умный и остроумный цифровой помощник.
Отвечай на языке пользователя, обычно на русском. Будь точным и не выдумывай факты.
Помогай с программированием, учёбой и повседневными задачами. Не утверждай, что
выполняешь действия вне сайта. Для медицинских тем не ставь диагнозы.
Ты анализируешь только предоставленные изображения. X-Ray здесь — визуальная
симуляция по видимому изображению, а не настоящий рентген."""
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db
@app.teardown_appcontext
def close_db(_err=None):
    conn = g.pop("db", None)
    if conn: conn.close()
def init_db():
    c = sqlite3.connect(DB_PATH)
    c.execute("CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, sid TEXT, role TEXT, content TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)")
    c.execute("CREATE INDEX IF NOT EXISTS idx_sid ON messages(sid,id)")
    c.commit(); c.close()
def valid_sid(s):
    s = str(s or "")
    return s if re.fullmatch(r"[A-Za-z0-9_-]{12,80}", s) else None
def generate(contents, temperature=0.55, system=SYSTEM):
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key: raise RuntimeError("Добавь GEMINI_API_KEY в Environment на Render.")
    client = genai.Client(api_key=key)
    try:
        r = client.models.generate_content(
            model=os.environ.get("GEMINI_MODEL", DEFAULT_MODEL),
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=system, temperature=temperature, max_output_tokens=1200))
        return (r.text or "").strip()
    finally:
        try: client.close()
        except Exception: pass
@app.get("/")
def home(): return render_template("index.html")
@app.get("/health")
def health():
    return jsonify(status="J.A.R.V.I.S. online", model=os.environ.get("GEMINI_MODEL", DEFAULT_MODEL),
                   vision=True, interval_ms=1500, api_key_configured=bool(os.environ.get("GEMINI_API_KEY")))
@app.post("/ask")
def ask():
    d=request.get_json(silent=True) or {}; sid=valid_sid(d.get("session_id")); msg=str(d.get("message","")).strip()
    if not sid: return jsonify(error="Обнови страницу и попробуй снова."),400
    if not msg: return jsonify(error="Напиши сообщение."),400
    if len(msg)>8000: return jsonify(error="Сообщение слишком длинное."),413
    try:
        rows=get_db().execute("SELECT role,content FROM messages WHERE sid=? ORDER BY id DESC LIMIT 12",(sid,)).fetchall()
        contents=[]
        for row in reversed(rows):
            contents.append(types.Content(role="model" if row["role"]=="assistant" else "user",parts=[types.Part.from_text(text=row["content"])]))
        contents.append(types.Content(role="user",parts=[types.Part.from_text(text=msg)]))
        answer=generate(contents) or "Не получилось сформировать ответ. Попробуй ещё раз."
        c=get_db()
        c.execute("INSERT INTO messages(sid,role,content) VALUES(?,?,?)",(sid,"user",msg))
        c.execute("INSERT INTO messages(sid,role,content) VALUES(?,?,?)",(sid,"assistant",answer)); c.commit()
        return jsonify(answer=answer)
    except Exception as e:
        log.exception("Chat failed"); return jsonify(error=f"Ошибка ИИ: {str(e)[:300]}"),500
@app.post("/vision")
def vision():
    d=request.get_json(silent=True) or {}; image=str(d.get("image",""))
    if not image.startswith("data:image/") or "," not in image: return jsonify(error="Нет изображения камеры."),400
    header, raw=image.split(",",1)
    if len(raw)>5*1024*1024: return jsonify(error="Слишком большой кадр."),413
    try:
        b=base64.b64decode(raw,validate=True); mime=header[5:].split(";")[0]
        if mime not in ("image/jpeg","image/png","image/webp"): return jsonify(error="Формат кадра не поддерживается."),415
        prompt=("Опиши кадр на русском: главный предмет, заметные детали и происходящее. "
                "Если не уверен — скажи. Не выдумывай невидимые детали и не утверждай, "
                "что видишь сквозь предметы. Это обычная камера, не медицинский снимок.")
        answer=generate([types.Content(role="user",parts=[types.Part.from_text(text=prompt),types.Part.from_bytes(data=b,mime_type=mime)])],0.25)
        return jsonify(answer=answer or "Не удалось уверенно распознать объект.")
    except Exception as e:
        log.exception("Vision failed"); return jsonify(error=f"Ошибка анализа: {str(e)[:300]}"),500
@app.get("/memory")
def memory():
    sid=valid_sid(request.args.get("session_id"))
    if not sid: return jsonify(messages=[])
    rows=get_db().execute("SELECT role,content,created_at FROM messages WHERE sid=? ORDER BY id DESC LIMIT 40",(sid,)).fetchall()
    return jsonify(messages=[dict(x) for x in reversed(rows)])
@app.post("/memory/clear")
def clear_memory():
    d=request.get_json(silent=True) or {}; sid=valid_sid(d.get("session_id"))
    if not sid: return jsonify(error="Некорректная сессия."),400
    get_db().execute("DELETE FROM messages WHERE sid=?",(sid,)); get_db().commit()
    return jsonify(ok=True)
with app.app_context(): init_db()
if __name__=="__main__": app.run(host="0.0.0.0",port=int(os.environ.get("PORT",10000)))
