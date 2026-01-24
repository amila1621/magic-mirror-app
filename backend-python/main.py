from fastapi import FastAPI

app = FastAPI()

@app.get("/")
def root():
    return {"status": "running", "message": "Fashion Insight API"}

@app.get("/api/v1/health")
def health():
    return {"status": "healthy"}

@app.get("/health")
def health_check():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)