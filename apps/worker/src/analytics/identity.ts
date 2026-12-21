// The Admin UUID is a bearer link to /p/ even AFTER withdrawal. Only use the
// already-public 12-byte post ID in reports sent to an external service.
// Put those bytes around a fixed UUIDv8 version/variant block.
export function analyticsUuid(id: string) {
  return id.slice(0, 8) + "-" + id.slice(8, 12) + "-8000-8000-" + id.slice(12);
}

export function analyticsPostId(value: string) {
  const parts = /^([0-9a-f]{8})-([0-9a-f]{4})-8000-8000-([0-9a-f]{12})$/.exec(value);
  return parts ? parts[1] + parts[2] + parts[3] : undefined;
}
