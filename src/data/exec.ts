type Getter<T> = {
  get: () => T | undefined | Promise<T | undefined>;
};

export async function qAll<T>(query: {
  all: () => T[] | Promise<T[]>;
}): Promise<T[]> {
  return await query.all();
}

export async function qGet<T>(query: Getter<T>): Promise<T | undefined> {
  return await query.get();
}

export async function qRun(query: {
  run: () => unknown | Promise<unknown>;
}): Promise<void> {
  await query.run();
}

export async function qOne<T>(value: T | Promise<T>): Promise<T> {
  return await value;
}
