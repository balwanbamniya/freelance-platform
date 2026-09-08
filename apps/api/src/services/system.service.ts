export function getServiceStatus() {
  return {
    service: "clientflow-api",
    status: "scaffold-ready",
  } as const;
}

export function getHealthStatus() {
  return {
    status: "ok",
  } as const;
}
