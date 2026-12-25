import "server-only";

const globalForFlights = globalThis as unknown as { vernierFlights?: Map<string, Promise<unknown>> };
const flights = (globalForFlights.vernierFlights ??= new Map());

/** Ten people opening the same chart cause one request, not ten. */
export function singleFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = flights.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const flight = run().finally(() => flights.delete(key));
  flights.set(key, flight);
  return flight;
}
