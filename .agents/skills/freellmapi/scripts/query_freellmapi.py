import urllib.request
import json
import sys

BASE_URL = "http://localhost:3001/v1"
API_KEY = "freellmapi-default-key"

def query_model(prompt: str, model: str = "auto"):
    """Query a model via the local FreeLLMAPI instance."""
    url = f"{BASE_URL}/chat/completions"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {API_KEY}"
    }
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": prompt}]
    }
    
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), headers=headers)
    try:
        with urllib.request.urlopen(req) as response:
            res = json.loads(response.read().decode("utf-8"))
            return res["choices"][0]["message"]["content"]
    except urllib.error.URLError as e:
        return f"Error connecting to FreeLLMAPI: {e}. Is FreeLLMAPI running on http://localhost:3001?"

if __name__ == "__main__":
    prompt = sys.argv[1] if len(sys.argv) > 1 else "Hello from Antigravity!"
    model = sys.argv[2] if len(sys.argv) > 2 else "auto"
    print(query_model(prompt, model))
