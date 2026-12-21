import { httpRouter } from "convex/server";
import { auth } from "./auth";
import { resendInbound } from "./emailIntakeActions";

const http = httpRouter();
auth.addHttpRoutes(http);
http.route({ path: "/email/inbound", method: "POST", handler: resendInbound });

export default http;
