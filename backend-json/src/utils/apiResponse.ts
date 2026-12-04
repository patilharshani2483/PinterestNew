import type { Response } from 'express';

/** Every endpoint answers {success:true,data,meta?} or {success:false,error}. */
export function ok<T>(res: Response, data: T, meta?: Record<string, unknown>) {
  return res.json({ success: true, data, ...(meta && { meta }) });
}
export function created<T>(res: Response, data: T) {
  return res.status(201).json({ success: true, data });
}
export function fail(res: Response, status: number, code: string, message: string, details?: unknown) {
  return res.status(status).json({ success: false, error: { code, message, ...(details !== undefined && { details }) } });
}
