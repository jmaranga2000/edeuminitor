export type HttpErrorResponse = string | Record<string, unknown>;

export class HttpException extends Error {
  constructor(
    readonly response: HttpErrorResponse,
    readonly status: number,
    defaultMessage: string,
  ) {
    const message = typeof response === "string"
      ? response
      : typeof response.message === "string"
        ? response.message
        : defaultMessage;
    super(message);
    this.name = new.target.name;
  }

  getResponse(): HttpErrorResponse {
    return this.response;
  }
}

export class BadRequestException extends HttpException {
  constructor(response: HttpErrorResponse = "Bad Request") {
    super(response, 400, "Bad Request");
  }
}

export class UnauthorizedException extends HttpException {
  constructor(response: HttpErrorResponse = "Unauthorized") {
    super(response, 401, "Unauthorized");
  }
}

export class ForbiddenException extends HttpException {
  constructor(response: HttpErrorResponse = "Forbidden") {
    super(response, 403, "Forbidden");
  }
}

export class NotFoundException extends HttpException {
  constructor(response: HttpErrorResponse = "Not Found") {
    super(response, 404, "Not Found");
  }
}

export class ConflictException extends HttpException {
  constructor(response: HttpErrorResponse = "Conflict") {
    super(response, 409, "Conflict");
  }
}

export class ServiceUnavailableException extends HttpException {
  constructor(response: HttpErrorResponse = "Service Unavailable") {
    super(response, 503, "Service Unavailable");
  }
}

export class TooManyRequestsException extends HttpException {
  constructor(response: HttpErrorResponse = "Too Many Requests") {
    super(response, 429, "Too Many Requests");
  }
}
