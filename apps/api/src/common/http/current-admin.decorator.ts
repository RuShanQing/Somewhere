import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { AppError } from '../errors/app-error';
import type { AdminContext, RequestWithContext } from './request.types';

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminContext => {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    if (!request.admin) {
      throw AppError.authRequired();
    }
    return request.admin;
  },
);