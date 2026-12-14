# Shadow-AI Gateway

Employee chat for the Submit Prompt use case. The app flags sensitive text, asks the employee to confirm redaction, then sends only the redacted prompt. Every original prompt is stored for the office admin.

## Online

The class link runs the same screens in the browser: <https://alteoziel.github.io/cs2450-shadow-ai-prototype/>

GitHub Pages cannot start the Python server. On that site the scan, the placeholders, the mock reply, and the admin log run in the page. Click **Use sample prompt**, then **Submit prompt**, then **Apply redaction and send**. Uncheck **Cedar Dental is allowed to send** to show the office that is not allowed to send. Open **Admin** and sign in with `cedar-demo`. Mock OpenAI and Mock Anthropic need no key. The test key is `shadow-test`.

The log and any saved keys stay in this browser. A real company key is stored here too, and Pages will say the company could not be reached if the browser is not allowed to call it. Running the app on a computer, below, is what calls the company.

## Run

```powershell
cd cs2450-shadow-ai-prototype
py -3 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

Open http://127.0.0.1:8000

Click **Use sample prompt**, then **Submit prompt**, then **Apply redaction and send**.

Mock OpenAI and Mock Anthropic work with no company key. The demo admin password in `.env` is `cedar-demo`. Open http://127.0.0.1:8000/admin to read the prompt log and to save an OpenAI, Anthropic, or Gemini key. Those keys stay in `data/` on this computer. After a key is saved, that company's models show up in the employee model list. The built-in test key is `shadow-test`. Saving it for a company unlocks that company's models and answers locally, without calling the company.
