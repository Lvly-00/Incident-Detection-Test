"""
AI Service entry point
"""
import uvicorn
from decouple import config

if __name__ == "__main__":
    host = config('AI_SERVICE_HOST', default='0.0.0.0')
    port = int(config('AI_SERVICE_PORT', default='8005'))
    uvicorn.run("app.api:app", host=host, port=port, reload=True)
