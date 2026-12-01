// Cloudflare Pages: всё, что начинается с /vsuet/, идёт через посредника.
import { proxyRequest } from '../../proxy.js';

export const onRequest = ({ request }) => proxyRequest(request);
