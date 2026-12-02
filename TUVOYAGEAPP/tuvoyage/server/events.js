// Hub de eventos em tempo real (Server-Sent Events). Sem WebSocket = sem dependências e passa por qualquer proxy.
const clients = new Map(); // userId -> Set<res>

export function addClient(userId, res) {
  if (!clients.has(userId)) clients.set(userId, new Set());
  clients.get(userId).add(res);
  res.on('close', () => {
    const set = clients.get(userId);
    if (!set) return;
    set.delete(res);
    if (!set.size) clients.delete(userId);
  });
}

const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;

/** Envia para todos os usuários conectados. */
export function broadcast(event, data) {
  const msg = frame(event, data);
  for (const set of clients.values()) for (const res of set) res.write(msg);
}

/** Envia só para um usuário (todas as abas/dispositivos dele). */
export function sendTo(userId, event, data) {
  const set = clients.get(userId);
  if (!set) return;
  const msg = frame(event, data);
  for (const res of set) res.write(msg);
}

export const onlineUserIds = () => [...clients.keys()];

setInterval(() => {
  for (const set of clients.values()) for (const res of set) res.write('event: ping\ndata: {}\n\n');
}, 25_000).unref();
