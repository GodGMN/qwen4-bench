import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";

/**
 * Validates input with zod. On failure replies 400 with field-level errors
 * and returns null; otherwise returns the parsed value.
 */
export function validate<T>(input: unknown, schema: ZodType<T>, res: Response): T | null {
  const result = schema.safeParse(input);
  if (!result.success) {
    res.status(400).json({
      error: "Invalid request",
      details: result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    });
    return null;
  }
  return result.data;
}

/** Wraps an async route handler so rejected promises reach the error middleware. */
export function ah(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    fn(req, res, next).catch(next);
  };
}