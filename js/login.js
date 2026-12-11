/* ==========================================================================
   登录 / 注册页逻辑
   登录：GET  /login?username=xxx&password=xxx   成功返回 token 字符串
   注册：POST /register  { username, password, name? }  name 为空则由后端用账号名兜底
   ========================================================================== */

(function () {
  'use strict';

  var els = {
    loginForm: document.getElementById('loginForm'),
    registerForm: document.getElementById('registerForm'),

    title: document.getElementById('authTitle'),
    desc: document.getElementById('authDesc'),

    username: document.getElementById('username'),
    password: document.getElementById('password'),
    loginBtn: document.getElementById('loginBtn'),
    loginError: document.getElementById('formError'),

    toRegister: document.getElementById('toRegisterBtn'),
    toLogin: document.getElementById('toLoginBtn'),

    regUsername: document.getElementById('regUsername'),
    regName: document.getElementById('regName'),
    regPassword: document.getElementById('regPassword'),
    regPassword2: document.getElementById('regPassword2'),
    registerBtn: document.getElementById('registerBtn'),
    regError: document.getElementById('regError')
  };

  /* ------------------------------------------------------------ 提示与状态 */

  function showError(box, message) {
    box.textContent = message;
    box.hidden = false;
  }

  function hideError(box) {
    box.hidden = true;
    box.textContent = '';
  }

  function setLoginLoading(loading) {
    els.loginBtn.disabled = loading;
    els.loginBtn.textContent = loading ? '登录中…' : '登录';
  }

  function setRegisterLoading(loading) {
    els.registerBtn.disabled = loading;
    els.registerBtn.textContent = loading ? '注册中…' : '注 册';
  }

  /* ------------------------------------------------------------ 表单切换 */

  function switchTo(mode) {
    var isLogin = mode === 'login';

    els.loginForm.hidden = !isLogin;
    els.registerForm.hidden = isLogin;

    els.title.textContent = isLogin ? '欢迎回来' : '创建账号';
    els.desc.textContent = isLogin ? '登录后继续你的单词记忆计划' : '注册后就能开始记录你的单词了';

    hideError(els.loginError);
    hideError(els.regError);

    if (isLogin) {
      els.username.focus();
    } else {
      els.regUsername.focus();
    }
  }

  els.toRegister.addEventListener('click', function () { switchTo('register'); });
  els.toLogin.addEventListener('click', function () { switchTo('login'); });

  /* ---------------------------------------------------------------- 登录 */

  els.loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    hideError(els.loginError);

    var username = els.username.value.trim();
    var password = els.password.value;

    if (!username) { showError(els.loginError, '请输入账号'); els.username.focus(); return; }
    if (!password) { showError(els.loginError, '请输入密码'); els.password.focus(); return; }

    setLoginLoading(true);
    try {
      var data = await Api.request('/login', {
        method: 'GET',
        params: { username: username, password: password },
        auth: false
      });

      var token = typeof data === 'string' ? data : (data && data.token);
      if (!token) throw new Error('服务端未返回 token');

      Api.setToken(token);

      // token 里带了 userId / username，解出来存一份，主页面直接用
      var payload = Api.decodePayload(token) || {};
      Api.setUser({
        userId: payload.userId !== undefined ? payload.userId : null,
        username: payload.username || username
      });

      location.replace('home.html');
    } catch (err) {
      showError(els.loginError, err.message || '登录失败，请稍后重试');
      setLoginLoading(false);
    }
  });

  /* ---------------------------------------------------------------- 注册 */

  var USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;

  els.registerForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    hideError(els.regError);

    var username = els.regUsername.value.trim();
    var name = els.regName.value.trim();
    var password = els.regPassword.value;
    var password2 = els.regPassword2.value;

    if (!USERNAME_RE.test(username)) {
      showError(els.regError, '账号需 3~20 位，只能用字母、数字或下划线');
      els.regUsername.focus();
      return;
    }
    if (password.length < 6 || password.length > 20) {
      showError(els.regError, '密码长度需在 6~20 位之间');
      els.regPassword.focus();
      return;
    }
    if (password !== password2) {
      showError(els.regError, '两次输入的密码不一致');
      els.regPassword2.focus();
      return;
    }

    setRegisterLoading(true);
    try {
      // 与后端 UserController.register 对齐：name 为空时不传该字段，由后端用账号名兜底
      var payload = { username: username, password: password };
      if (name) payload.name = name;

      await Api.request('/register', {
        method: 'POST',
        auth: false,
        body: payload
      });

      Api.toast('注册成功，请登录');

      els.regPassword.value = '';
      els.regPassword2.value = '';
      els.regName.value = '';
      els.username.value = username;
      els.password.value = '';

      switchTo('login');
      els.password.focus();
    } catch (err) {
      showError(els.regError, err.message || '注册失败，请稍后重试');
    } finally {
      setRegisterLoading(false);
    }
  });

  /* ---------------------------------------------------------------- 启动 */

  // 登录页不留旧凭证，避免带着过期 token 进主页面
  Api.clearAuth();
  els.username.focus();
})();
