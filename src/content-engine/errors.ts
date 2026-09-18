export class ValidationError extends Error {
  field: string;
  source: string | null;

  constructor(field: string, message: string, source: string | null = null) {
    super(source === null ? message : `${source}: ${message}`);
    this.name = 'ValidationError';
    this.field = field;
    this.source = source;
  }
}

export function fail(field: string, message: string, source: string | null = null): never {
  throw new ValidationError(field, message, source);
}
