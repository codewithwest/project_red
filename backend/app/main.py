import os, secrets
import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field
app=FastAPI(title="Nexus OS API",version="0.1.0")
TOKEN=os.environ["NEXUS_API_TOKEN"]
SANDBOX=os.getenv("SANDBOX_URL","http://sandbox:8090")
MODEL=os.getenv("MODEL_URL","http://llm:8080")
class RunRequest(BaseModel):
 command:str=Field(min_length=1,max_length=2000)
 cwd:str="/workspace"
 timeout:int=Field(default=30,ge=1,le=60)
class ChatRequest(BaseModel):
 message:str=Field(min_length=1,max_length=4000)
def auth(value):
 if not value or not secrets.compare_digest(value,TOKEN): raise HTTPException(401,"Missing or invalid X-Nexus-Token")
@app.get("/health")
async def health(): return {"ok":True,"service":"nexus-api"}
@app.post("/api/command")
async def command(body:RunRequest,x_nexus_token:str|None=Header(default=None)):
 auth(x_nexus_token)
 async with httpx.AsyncClient(timeout=body.timeout+5) as client:
  try:
   r=await client.post(f"{SANDBOX}/run",json=body.model_dump());r.raise_for_status();return r.json()
  except httpx.HTTPError as e: raise HTTPException(502,f"Sandbox unavailable: {e}")
@app.post("/api/chat")
async def chat(body:ChatRequest,x_nexus_token:str|None=Header(default=None)):
 auth(x_nexus_token)
 prompt=("You are Nexus, a careful local assistant. You do not have tools in this endpoint. Never claim to execute commands or change files. Give concise plans.\nUser: "+body.message+"\nNexus:")
 async with httpx.AsyncClient(timeout=90) as client:
  try:
   r=await client.post(f"{MODEL}/completion",json={"prompt":prompt,"n_predict":180,"temperature":0.2});r.raise_for_status()
   return {"reply":r.json().get("content","").strip(),"model":"local"}
  except httpx.HTTPError: return {"reply":"The local model is offline. Start it with: docker compose --profile ai up -d","model":"offline"}
