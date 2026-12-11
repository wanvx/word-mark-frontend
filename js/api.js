/* ==========================================================================
   单词组记 · 前端请求封装
   后端统一响应格式：{ code: 1 成功 / 0 失败, msg: string, data: any }
   鉴权：登录后把 token 存 localStorage，每个请求放在请求头 token 里
   ========================================================================== */

(function (global) {
  'use strict';

  var TOKEN_KEY = 'wm_token';
  var USER_KEY = 'wm_user';

  // 前端由 nginx 托管时，接口统一走 /api 前缀，由 nginx 反向代理到 8080（并去掉 /api）
  // 如果哪天改成直接由 Spring Boot 提供静态资源，把这里改成 ''
  var API_BASE = '/api';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  }

  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  function getUser() {
    try {
      return JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function setUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user || null));
  }

  function clearAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  /** 解析 JWT 的 payload（第二段），用来拿 userId / username，不校验签名 */
  function decodePayload(token) {
    if (!token || token.split('.').length < 2) return null;
    try {
      var base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      var padded = base64 + '==='.slice((base64.length + 3) % 4);
      var binary = atob(padded);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return JSON.parse(new TextDecoder('utf-8').decode(bytes));
    } catch (e) {
      return null;
    }
  }

  /**
   * 统一请求方法
   * @param {string} path   例如 '/login'
   * @param {object} options { method, params, body, auth, silent }
   *   silent = true 时不自动弹提示（由调用方自己处理错误展示）
   */
  async function request(path, options) {
    var opts = options || {};
    var method = opts.method || 'GET';
    var url = API_BASE + path;
    var silent = opts.silent === true;

    if (opts.params) {
      var query = new URLSearchParams();
      Object.keys(opts.params).forEach(function (key) {
        var value = opts.params[key];
        if (value !== undefined && value !== null && value !== '') {
          query.append(key, value);
        }
      });
      var qs = query.toString();
      if (qs) url += (url.indexOf('?') === -1 ? '?' : '&') + qs;
    }

    var headers = {};
    if (opts.auth !== false) {
      headers['token'] = getToken();
    }

    var init = { method: method, headers: headers };
    if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }

    var response;
    try {
      response = await fetch(url, init);
    } catch (e) {
      var netMessage = '无法连接服务器，请确认后端已启动';
      if (!silent) toast(netMessage, true);
      throw new Error(netMessage);
    }

    var text = await response.text();
    var payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch (e) {
      payload = null; // 后端返回了非 JSON（例如 405/500 错误页）
    }

    if (!response.ok) {
      var httpMessage = (payload && (payload.msg || payload.message)) || ('请求失败（HTTP ' + response.status + '）');
      if (!silent) toast(httpMessage, true);
      throw new Error(httpMessage);
    }

    // 统一约定：code !== 1 即业务失败，屏幕上方弹出错误信息，同时把错误抛给调用方
    if (!payload || payload.code !== 1) {
      var bizMessage = (payload && payload.msg) || '请求失败';
      if (!silent) toast(bizMessage, true);
      throw new Error(bizMessage);
    }

    return payload.data;
  }

  function toast(message, isError) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'toast is-visible' + (isError ? ' is-error' : '');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      el.className = 'toast' + (isError ? ' is-error' : '');
    }, 2800);
  }

  global.Api = {
    request: request,
    getToken: getToken,
    setToken: setToken,
    getUser: getUser,
    setUser: setUser,
    clearAuth: clearAuth,
    decodePayload: decodePayload,
    toast: toast
  };
})(window);
