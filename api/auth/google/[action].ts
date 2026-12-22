import { handleGoogleAuthRequest } from "../../../server/googleAuthBroker.js";

export async function POST(request: Request): Promise<Response> {
  return handleGoogleAuthRequest(request, {
    googleClientId: process.env.GOOGLE_DRIVE_CLIENT_ID ?? "",
    googleClientSecret: process.env.GOOGLE_DRIVE_CLIENT_SECRET ?? "",
    allowedOrigin: process.env.GOOGLE_DRIVE_AUTH_ALLOWED_ORIGIN ?? "",
  });
}
