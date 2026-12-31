// Workers 版のテスト用の入口。クッキー test-user のメールアドレスで、Cloudflare Access にサインインしていることにする。なければサインインなし
import worker, { Doc } from '../../worker/worker.js';

export { Doc };
export default {
  fetch(req, env) {
    const user = req.headers.get('cookie')?.match(/test-user=([^;]*)/)?.[1];
    return worker.fetch(req, env, user === undefined ? {} : { access: { getIdentity: async () => ({ email: decodeURIComponent(user) || undefined }) } });
  },
};
