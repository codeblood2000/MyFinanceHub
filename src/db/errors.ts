export class NotFoundError extends Error {
  constructor(entity: string, id: number) {
    super(`${entity} ${id} not found`);
    this.name = "NotFoundError";
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

// Both the Tauri plugin (string errors) and node:sqlite (Error objects) include SQLite's message text.
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export const isUniqueViolation = (err: unknown): boolean =>
  messageOf(err).includes("UNIQUE constraint failed");

export const isForeignKeyViolation = (err: unknown): boolean =>
  messageOf(err).includes("FOREIGN KEY constraint failed");

/** Runs a write and converts SQLite constraint failures into friendly domain errors. */
export async function withConstraintErrors<T>(
  write: () => Promise<T>,
  messages: { unique?: string; foreignKey?: string },
): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (messages.unique && isUniqueViolation(err)) throw new ConflictError(messages.unique);
    if (messages.foreignKey && isForeignKeyViolation(err))
      throw new ConflictError(messages.foreignKey);
    throw err;
  }
}
