import type { NextApiHandler } from "next";
import { createApiApplication } from "../../../api-runtime/api/create-api-application.js";

let applicationPromise: ReturnType<typeof createApiApplication> | undefined;

function getApplication(): ReturnType<typeof createApiApplication> {
  if (!applicationPromise) {
    applicationPromise = createApiApplication("edumonitor-next-api-function", "api/v1")
      .catch((error: unknown) => {
        applicationPromise = undefined;
        throw error;
      });
  }
  return applicationPromise;
}

const handler: NextApiHandler = async (request, response) => {
  const application = await getApplication();
  application.getHttpAdapter().getInstance()(request, response);
};

export const config = {
  api: {
    bodyParser: false,
    externalResolver: true,
  },
};

export default handler;
