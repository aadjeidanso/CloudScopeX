from fastapi import FastAPI
from app.routers.organizations import router as org_router
from app.routers.auth import router as auth_router
from app.routers.services import router as services_router
from app.routers.alert_rules import router as alert_rules_router
from app.routers.alert_events import router as alert_events_router
from app.routers.cloud_accounts import router as cloud_accounts_router
from app.routers.costs import router as costs_router
from app.routers.api_keys import router as api_keys_router
from app.routers.audit_logs import router as audit_logs_router
from app.routers.notifications import router as notifications_router
from app.routers.platform_alerts import router as platform_alerts_router
from app.routers.integrations import router as integrations_router
from app.routers.service_metrics import router as service_metrics_router
from fastapi.middleware.cors import CORSMiddleware
from prometheus_fastapi_instrumentator import Instrumentator


app = FastAPI(title="CloudScopeX API")

origins = [
    "http://localhost:5174",  # Vite dev server
    "http://127.0.0.1:5174",
    "http://localhost:5173",  # Vite dev server
    "http://127.0.0.1:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],   # GET, POST, PUT, DELETE, etc.
    allow_headers=["*"],   # Authorization, Content-Type, etc.
)

@app.get("/health")
def health():
    return {"status": "ok"}

app.include_router(org_router)
app.include_router(auth_router)
app.include_router(services_router)
app.include_router(alert_rules_router)
app.include_router(alert_events_router)
app.include_router(cloud_accounts_router)
app.include_router(costs_router)
app.include_router(api_keys_router)
app.include_router(audit_logs_router)
app.include_router(notifications_router)
app.include_router(platform_alerts_router)
app.include_router(integrations_router)
app.include_router(service_metrics_router)

Instrumentator().instrument(app).expose(app, include_in_schema=False)
