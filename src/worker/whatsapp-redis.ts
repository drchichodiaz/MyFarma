import { redis } from "@/server/redis";

/** Redis con lazyConnect: conectar antes del primer uso. */
export async function ready() {
  if (redis.status === "wait") await redis.connect();
}

/** Una vez por clave y período (mensajes repetidos de Meta, ayuda, avisos). */
export async function once(key: string, seconds: number) {
  await ready();
  return (await redis.set(key, "1", "EX", seconds, "NX")) === "OK";
}

/** Cuenta un uso; false si pasó de `max` en la ventana (protege el bot de un número que spamea). */
export async function underLimit(key: string, max: number, seconds: number) {
  await ready();
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, seconds);
  return n <= max;
}

/** Un JSON con vencimiento (estado de una conversación). */
export async function getJson<T>(key: string): Promise<T | null> {
  await ready();
  const raw = await redis.get(key);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function setJson(key: string, value: unknown, seconds: number) {
  await ready();
  await redis.set(key, JSON.stringify(value), "EX", seconds);
}

export async function del(key: string) {
  await ready();
  await redis.del(key);
}
