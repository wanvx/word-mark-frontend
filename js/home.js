/* ==========================================================================
   主页面逻辑
   - 我的：GET /user + GET /book，展示姓名 / ID / 账号 / 当前书籍
   - 切换书籍：PUT /book?bookId=xx
   - 身份由后端从 token 解析，前端不再传 userId
   - 下拉框为自定义组件（原生 select 在 Windows 下选项面板无法改样式）
   ========================================================================== */

(function () {
  'use strict';

  var state = {
    user: null,
    books: [],
    currentBookId: ''
  };

  var els = {
    nav: document.getElementById('sideNav'),
    logoutBtn: document.getElementById('logoutBtn'),
    pageTitle: document.getElementById('pageTitle'),
    pageSub: document.getElementById('pageSub'),
    topbarUser: document.getElementById('topbarUser'),
    topAvatar: document.getElementById('topAvatar'),
    topName: document.getElementById('topName'),

    profileAvatar: document.getElementById('profileAvatar'),
    profileName: document.getElementById('profileName'),
    profileAccount: document.getElementById('profileAccount'),
    metaId: document.getElementById('metaId'),
    metaUsername: document.getElementById('metaUsername'),
    metaName: document.getElementById('metaName'),

    dropdown: document.getElementById('bookDropdown'),
    trigger: document.getElementById('bookTrigger'),
    value: document.getElementById('bookValue'),
    menu: document.getElementById('bookMenu'),
    bookHint: document.getElementById('bookHint'),
    bookTotal: document.getElementById('bookTotalValue')
  };

  /* -------------------------------------------------- 书籍与单词目录 状态 */

  var cat = {
    books: [],
    selected: [],
    rows: [],
    keyword: '',
    status: '',
    sortBy: 1,
    sortOrder: 0,
    startNum: 1,
    pageSize: 10,
    total: 0,
    reqSeq: 0
  };

  var catEls = {
    list: document.getElementById('bookList'),
    count: document.getElementById('bookCount'),
    clearBtn: document.getElementById('bookClearBtn'),
    keyword: document.getElementById('wordKeyword'),
    searchBtn: document.getElementById('wordSearchBtn'),
    status: document.getElementById('filterStatus'),
    sortBy: document.getElementById('filterSortBy'),
    sortOrder: document.getElementById('filterSortOrder'),
    pageSize: document.getElementById('pageSize'),
    tbody: document.getElementById('wordTbody'),
    empty: document.getElementById('wordEmpty'),
    emptyTitle: document.getElementById('wordEmptyTitle'),
    emptyDesc: document.getElementById('wordEmptyDesc'),
    total: document.getElementById('wordTotal'),
    pager: document.getElementById('pager')
  };

  /* ------------------------------------------------------------ 确认弹窗 */

  var modalEls = {
    root: document.getElementById('confirmModal'),
    title: document.getElementById('confirmTitle'),
    desc: document.getElementById('confirmDesc'),
    ok: document.getElementById('confirmOk'),
    cancel: document.getElementById('confirmCancel')
  };

  var modalResolve = null;

  function settleConfirm(result) {
    if (!modalResolve) return;
    var resolve = modalResolve;
    modalResolve = null;
    modalEls.root.hidden = true;
    resolve(result);
  }

  /** 打开确认弹窗，返回 Promise<boolean> */
  function openConfirm(options) {
    return new Promise(function (resolve) {
      modalEls.title.textContent = options.title || '确认操作';
      modalEls.desc.textContent = options.desc || '';
      modalEls.ok.textContent = options.confirmText || '确定';
      modalEls.cancel.textContent = options.cancelText || '取消';
      modalEls.root.hidden = false;
      modalResolve = resolve;
      modalEls.cancel.focus();
    });
  }

  modalEls.ok.addEventListener('click', function () { settleConfirm(true); });
  modalEls.cancel.addEventListener('click', function () { settleConfirm(false); });

  modalEls.root.addEventListener('click', function (event) {
    if (event.target.dataset.close === '1') settleConfirm(false);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !modalEls.root.hidden) settleConfirm(false);
  });

  // 未登录直接回登录页
  if (!Api.getToken()) {
    location.replace('login.html');
    return;
  }

  /* ---------------------------------------------------------------- 视图切换 */

  els.nav.addEventListener('click', function (event) {
    var button = event.target.closest('.nav-item[data-view]');
    if (!button) return;
    switchView(button.dataset.view, button);
  });

  function switchView(view, button) {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-item[data-view]'), function (item) {
      item.classList.toggle('is-active', item === button);
    });

    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (section) {
      section.hidden = section.id !== 'view-' + view;
    });

    els.pageTitle.textContent = button.dataset.title;
    els.pageSub.textContent = button.dataset.sub;

    closeMenu();

    if (view === 'profile') {
      loadProfile();
    }

    if (view === 'books') {
      openCatalog();
    }

    if (view === 'study') {
      openStudy();
    }

    if (view === 'exam' && window.ExamPage) {
      window.ExamPage.open();
    }
  }

  /* -------------------------------------------------------------- 数据加载 */

  function resolveUserId() {
    var payload = Api.decodePayload(Api.getToken()) || {};
    var cached = Api.getUser() || {};
    if (payload.userId !== undefined && payload.userId !== null) return payload.userId;
    return cached.userId;
  }

  function setProfileLoading() {
    els.profileName.textContent = '加载中…';
    els.profileAccount.textContent = '正在读取账号信息';
    els.metaId.textContent = '—';
    els.metaUsername.textContent = '—';
    els.metaName.textContent = '—';

    els.trigger.disabled = true;
    setTriggerText('加载中…', true);
    els.menu.innerHTML = '';
    setHint('—');
  }

  async function loadProfile() {
    var userId = resolveUserId();
    if (userId === undefined || userId === null || userId === '') {
      Api.clearAuth();
      location.replace('login.html');
      return;
    }

    setProfileLoading();
    try {
      var results = await Promise.all([
        Api.request('/user'),
        Api.request('/book')
      ]);
      renderUser(results[0]);
      renderBooks(results[1] || []);
      loadBookStats(results[1] || []);
    } catch (err) {
      var message = err.message || '加载失败';
      if (message.indexOf('令牌') !== -1) {
        Api.clearAuth();
        location.replace('login.html');
        return;
      }
      els.profileName.textContent = '加载失败';
      els.profileAccount.textContent = message;
      els.trigger.disabled = true;
      setTriggerText('加载失败', true);
      els.menu.innerHTML = '';
      setHint(message, 'error');
    }
  }

  function renderUser(user) {
    if (!user) {
      els.profileName.textContent = '未找到用户信息';
      els.profileAccount.textContent = '请检查 /user 接口返回';
      return;
    }

    state.user = user;
    var displayName = user.name || user.username || '未命名用户';
    var initial = String(displayName).trim().charAt(0).toUpperCase() || 'W';

    els.profileAvatar.textContent = initial;
    els.profileName.textContent = displayName;
    els.profileAccount.textContent = '@' + (user.username || '—');
    els.metaId.textContent = user.userId !== undefined && user.userId !== null ? user.userId : '—';
    els.metaUsername.textContent = user.username || '—';
    els.metaName.textContent = user.name || '—';

    els.topbarUser.hidden = false;
    els.topAvatar.textContent = initial;
    els.topName.textContent = displayName;
  }

  function renderBooks(books) {
    state.books = books;
    els.menu.innerHTML = '';

    if (!books.length) {
      setTriggerText('暂无单词书', true);
      els.trigger.disabled = true;
      setHint('系统中还没有单词书数据', 'error');
      return;
    }

    books.forEach(function (book) {
      els.menu.appendChild(buildOption(book));
    });

    var matched = matchCurrentBook(books, state.user);

    if (matched) {
      state.currentBookId = String(matched.bookId);
      markSelected(state.currentBookId);
      setTriggerText(matched.bookName, false);
      setHint('当前使用：' + matched.bookName, 'ok');
    } else {
      state.currentBookId = '';
      setTriggerText('请选择单词书', true);
      setHint('还没有选择单词书，选一本开始学习吧');
    }

    els.trigger.disabled = false;
  }

  /* --------------------------------------------------- 已背单词数量统计 */

  /** 查询符合条件的单词数量（POST /word/queryCount，data 是纯数字） */
  async function countQuery(body) {
    var value = await Api.request('/word/queryCount', { method: 'POST', body: body });
    return Number(value) || 0;
  }

  /** 某几本书「背过」的词数 = 总数 - 未学数（status = -1 表示未学） */
  async function learnedCountOf(bookIds) {
    var total = await countQuery({ bookIds: bookIds });
    var unlearned = await countQuery({ bookIds: bookIds, status: -1 });
    return Math.max(0, total - unlearned);
  }

  /** 我的页：给每个书籍选项补「已背 N」，底部显示累计 */
  async function loadBookStats(books) {
    if (!books.length) {
      els.bookTotal.textContent = '0';
      return;
    }

    els.bookTotal.textContent = '—';

    var learnedList;
    try {
      learnedList = await Promise.all(books.map(function (book) {
        return learnedCountOf([book.bookId]).catch(function () { return null; });
      }));
    } catch (e) {
      els.bookTotal.textContent = '—';
      return;
    }

    var total = 0;
    var allFailed = true;

    learnedList.forEach(function (learned, index) {
      if (learned === null || learned === undefined) return;

      allFailed = false;
      total += learned;

      var badge = els.menu.querySelector('.option-count[data-book-id="' + books[index].bookId + '"]');
      if (badge) badge.textContent = '已背 ' + learned;
    });

    els.bookTotal.textContent = allFailed ? '—' : String(total);
  }

  /** user.target 可能是 bookId（数字）也可能是书名（字符串），两种都兼容 */
  function matchCurrentBook(books, user) {
    if (!user) return null;
    var target = user.target;
    if (target === undefined || target === null || target === '') return null;

    for (var i = 0; i < books.length; i++) {
      if (String(books[i].bookId) === String(target)) return books[i];
      if (books[i].bookName === target) return books[i];
    }
    return null;
  }

  /* ------------------------------------------------------------ 自定义下拉框 */

  function buildOption(book) {
    var option = document.createElement('button');
    option.type = 'button';
    option.className = 'dropdown-option';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.dataset.value = String(book.bookId);

    var name = document.createElement('span');
    name.className = 'option-name';
    name.textContent = book.bookName;
    option.appendChild(name);

    var count = document.createElement('span');
    count.className = 'option-count';
    count.dataset.bookId = String(book.bookId);
    count.textContent = '';
    option.appendChild(count);

    if (book.target) {
      var tag = document.createElement('span');
      tag.className = 'option-tag';
      tag.textContent = book.target;
      option.appendChild(tag);
    }

    var check = document.createElement('span');
    check.className = 'option-check';
    check.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
      ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';
    option.appendChild(check);

    option.addEventListener('click', function () {
      chooseBook(book);
    });

    return option;
  }

  function getOptions() {
    return Array.prototype.slice.call(els.menu.querySelectorAll('.dropdown-option'));
  }

  function markSelected(bookId) {
    getOptions().forEach(function (option) {
      var selected = option.dataset.value === String(bookId);
      option.classList.toggle('is-selected', selected);
      option.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  }

  function setTriggerText(text, isPlaceholder) {
    els.value.textContent = text;
    els.value.classList.toggle('is-placeholder', !!isPlaceholder);
  }

  function openMenu() {
    if (els.trigger.disabled || !state.books.length) return;
    els.dropdown.classList.add('is-open');
    els.trigger.setAttribute('aria-expanded', 'true');

    var target = els.menu.querySelector('.dropdown-option.is-selected') || getOptions()[0];
    if (target) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
  }

  function closeMenu() {
    if (!els.dropdown.classList.contains('is-open')) return;
    els.dropdown.classList.remove('is-open');
    els.trigger.setAttribute('aria-expanded', 'false');
  }

  els.trigger.addEventListener('click', function () {
    if (els.dropdown.classList.contains('is-open')) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  els.trigger.addEventListener('keydown', function (event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openMenu();
    }
  });

  els.menu.addEventListener('keydown', function (event) {
    var options = getOptions();
    var index = options.indexOf(document.activeElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      options[Math.min(index + 1, options.length - 1)].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      options[Math.max(index - 1, 0)].focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      options[0].focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      options[options.length - 1].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      els.trigger.focus();
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  });

  document.addEventListener('click', function (event) {
    if (!els.dropdown.contains(event.target)) {
      closeMenu();
    }
  });

  /* ------------------------------------------------------------ 切换当前书籍 */

  async function chooseBook(book) {
    var bookId = String(book.bookId);
    closeMenu();

    if (bookId === state.currentBookId) return;

    els.trigger.disabled = true;
    setHint('正在保存…');

    try {
      await Api.request('/book', {
        method: 'POST',
        params: { bookId: bookId }
      });

      state.currentBookId = bookId;
      if (state.user) state.user.target = Number(bookId);

      markSelected(bookId);
      setTriggerText(book.bookName, false);
      setHint('已切换为：' + book.bookName, 'ok');
      syncStudyBook(bookId, book.bookName);
      Api.toast('已切换当前书籍：' + book.bookName);
    } catch (err) {
      setHint('保存失败：' + err.message, 'error');
    } finally {
      els.trigger.disabled = false;
      els.trigger.focus();
    }
  }

  els.logoutBtn.addEventListener('click', function () {
    Api.clearAuth();
    location.replace('login.html');
  });

  function setHint(text, type) {
    els.bookHint.textContent = text;
    els.bookHint.className = 'hint' + (type ? ' is-' + type : '');
  }

  /* ------------------------------------------------------- 书籍与单词目录 */

  var STATUS_LABEL = { '0': '记得', '1': '模糊', '2': '不记得', 'none': '未学' };

  /** 统一状态键：null / undefined / '' 都归为未学，其余转字符串 */
  function statusKey(value) {
    return (value === null || value === undefined || value === '') ? 'none' : String(value);
  }

  /** 每次进入该视图：拉取全部书籍 → 恢复勾选 → 有选中才查单词 */
  async function openCatalog() {
    await loadCatalogBooks();

    if (!cat.selected.length) {
      catEls.tbody.innerHTML = '';
      catEls.pager.innerHTML = '';
      catEls.total.textContent = '';
      showWordEmpty('还没有选择单词书', '在左侧勾选一本或多本单词书，右侧会显示其中的单词');
      return;
    }

    cat.startNum = 1;
    await queryWords();
  }

  async function loadCatalogBooks() {
    catEls.list.innerHTML = '<p class="book-loading">正在加载书籍…</p>';

    try {
      var books = await Api.request('/book');
      cat.books = books || [];

      // 书籍可能被删过，过滤掉已经不存在的老选择
      cat.selected = cat.selected.filter(function (id) {
        return cat.books.some(function (book) {
          return Number(book.bookId) === Number(id);
        });
      });

      renderBookList();
    } catch (err) {
      catEls.list.innerHTML = '<p class="book-loading">加载失败：' + escapeHtml(err.message) + '</p>';
      catEls.count.textContent = '—';
      catEls.clearBtn.disabled = true;
    }
  }

  function renderBookList() {
    catEls.list.innerHTML = '';
    catEls.count.textContent = cat.books.length + ' 本';
    catEls.clearBtn.disabled = !cat.selected.length;

    if (!cat.books.length) {
      catEls.list.innerHTML = '<p class="book-loading">系统中还没有单词书</p>';
      return;
    }

    cat.books.forEach(function (book) {
      var id = Number(book.bookId);
      var checked = cat.selected.indexOf(id) !== -1;

      var item = document.createElement('label');
      item.className = 'book-item' + (checked ? ' is-checked' : '');

      var input = document.createElement('input');
      input.type = 'checkbox';
      input.value = String(id);
      input.checked = checked;

      var main = document.createElement('div');
      main.className = 'book-item-main';

      var name = document.createElement('div');
      name.className = 'book-item-name';
      name.textContent = book.bookName || '未命名单词书';
      main.appendChild(name);

      var metaParts = [];
      if (book.target) metaParts.push(book.target);
      if (book.info) metaParts.push(book.info);
      if (metaParts.length) {
        var meta = document.createElement('div');
        meta.className = 'book-item-meta';
        meta.textContent = metaParts.join(' · ');
        main.appendChild(meta);
      }

      item.appendChild(input);
      item.appendChild(main);

      input.addEventListener('change', function () {
        toggleBook(id, input.checked, item);
      });

      catEls.list.appendChild(item);
    });
  }

  function toggleBook(id, checked, item) {
    if (checked) {
      if (cat.selected.indexOf(id) === -1) cat.selected.push(id);
    } else {
      cat.selected = cat.selected.filter(function (value) {
        return value !== id;
      });
    }

    item.classList.toggle('is-checked', checked);
    catEls.clearBtn.disabled = !cat.selected.length;
    cat.startNum = 1;

    if (!cat.selected.length) {
      catEls.tbody.innerHTML = '';
      catEls.pager.innerHTML = '';
      catEls.total.textContent = '';
      showWordEmpty('还没有选择单词书', '在左侧勾选一本或多本单词书，右侧会显示其中的单词');
      return;
    }

    queryWords();
  }

  async function queryWords() {
    if (!cat.selected.length) return;

    var seq = ++cat.reqSeq;

    var payload = {
      bookIds: cat.selected.slice(),
      sortBy: Number(cat.sortBy),
      sortOrder: Number(cat.sortOrder),
      startNum: cat.startNum,
      pageSize: cat.pageSize
    };
    if (cat.keyword) payload.keyword = cat.keyword;
    if (cat.status !== '') payload.status = Number(cat.status);

    catEls.empty.hidden = false;
    catEls.emptyTitle.textContent = '正在查询…';
    catEls.emptyDesc.textContent = '请稍候';

    try {
      var data = await Api.request('/word/queryWord', { method: 'POST', body: payload });
      if (seq !== cat.reqSeq) return; // 丢弃过期响应

      cat.total = data && data.total ? Number(data.total) : 0;
      cat.rows = (data && data.list) || [];
      var totalPages = Math.max(1, Math.ceil(cat.total / cat.pageSize));

      // 删到最后一页之后了，回退一页重查
      if (cat.startNum > totalPages) {
        cat.startNum = totalPages;
        return queryWords();
      }

      renderWords(cat.rows);
      renderPager(totalPages);
      catEls.total.textContent = '共 ' + cat.total + ' 条';
    } catch (err) {
      if (seq !== cat.reqSeq) return;
      catEls.tbody.innerHTML = '';
      catEls.pager.innerHTML = '';
      catEls.total.textContent = '';
      showWordEmpty('查询失败', err.message || '请稍后重试');
    }
  }

  function renderWords(list) {
    catEls.tbody.innerHTML = '';

    if (!list.length) {
      showWordEmpty('没有匹配的单词', '换个关键词，或者调整状态与书籍筛选');
      return;
    }

    var fragment = document.createDocumentFragment();

    list.forEach(function (row) {
      var tr = document.createElement('tr');

      var tdWord = document.createElement('td');
      var word = document.createElement('span');
      word.className = 'word-cell';
      word.textContent = row.word || '';
      tdWord.appendChild(word);

      var tdChinese = document.createElement('td');
      tdChinese.textContent = row.chinese || '';

      var tdStatus = document.createElement('td');
      var currentStatus = statusKey(row.status);

      var statusSelect = createSelect({
        items: [
          { value: 'none', label: STATUS_LABEL.none },
          { value: 0, label: STATUS_LABEL['0'] },
          { value: 1, label: STATUS_LABEL['1'] },
          { value: 2, label: STATUS_LABEL['2'] }
        ],
        value: currentStatus,
        tone: true,
        size: 'sm',
        onChange: function (value) {
          changeStatus(row, value, statusSelect);
        }
      });

      tdStatus.appendChild(statusSelect.el);

      var tdForget = document.createElement('td');
      tdForget.textContent = row.forgetCnt === null || row.forgetCnt === undefined ? '0' : row.forgetCnt;

      tr.appendChild(tdWord);
      tr.appendChild(tdChinese);
      tr.appendChild(tdStatus);
      tr.appendChild(tdForget);
      fragment.appendChild(tr);
    });

    catEls.tbody.appendChild(fragment);
    catEls.empty.hidden = true;
  }

  /** 状态下拉：既是展示也是修改入口 */
  async function changeStatus(row, value, select) {
    var triggerEl = select.el.querySelector('.cselect-trigger');

    // 选“未学” = 删除这条记忆关系，先让用户确认
    if (value === 'none') {
      var confirmed = await openConfirm({
        title: '重置为未学',
        desc: '重置为未学将会清除这个词的记忆状态与忘记次数，且无法恢复。确定要重置吗？',
        confirmText: '重置',
        cancelText: '取消'
      });

      if (!confirmed) {
        select.setValue(statusKey(row.status));   // 还原显示，不发请求
        return;
      }

      if (triggerEl) triggerEl.disabled = true;
      try {
        await Api.request('/word', {
          method: 'DELETE',
          params: { wordId: row.wordId }
        });

        row.status = null;
        row.forgetCnt = 0;
        Api.toast('已重置为未学');
        afterStatusChanged();
      } catch (err) {
        select.setValue(statusKey(row.status));
      } finally {
        if (triggerEl) triggerEl.disabled = false;
      }
      return;
    }

    var status = Number(value);
    if (triggerEl) triggerEl.disabled = true;

    try {
      await Api.request('/word', {
        method: 'PUT',
        body: {
          wordId: row.wordId,
          status: status,
          remainTimes: status
        }
      });

      row.status = status;
      Api.toast('已标记为「' + STATUS_LABEL[statusKey(status)] + '」');
      afterStatusChanged();
    } catch (err) {
      select.setValue(statusKey(row.status)); // 失败回滚到原来的档位
    } finally {
      if (triggerEl) triggerEl.disabled = false;
    }
  }

  function afterStatusChanged() {
    // 正在按状态筛选时，改完可能不再符合条件，重新查一次最可靠
    if (cat.status !== '') {
      queryWords();
    } else {
      renderWords(cat.rows);
    }
  }

  function renderPager(totalPages) {
    catEls.pager.innerHTML = '';

    catEls.pager.appendChild(buildPageBtn('上一页', cat.startNum > 1, function () {
      goPage(cat.startNum - 1);
    }));

    pageNumbers(totalPages).forEach(function (page) {
      if (page === '...') {
        var gap = document.createElement('span');
        gap.className = 'pager-gap';
        gap.textContent = '…';
        catEls.pager.appendChild(gap);
        return;
      }

      catEls.pager.appendChild(buildPageBtn(String(page), true, function () {
        goPage(page);
      }, page === cat.startNum));
    });

    catEls.pager.appendChild(buildPageBtn('下一页', cat.startNum < totalPages, function () {
      goPage(cat.startNum + 1);
    }));
  }

  function buildPageBtn(label, enabled, onClick, isCurrent) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.disabled = !enabled;
    if (isCurrent) btn.classList.add('is-current');
    btn.addEventListener('click', onClick);
    return btn;
  }

  function pageNumbers(totalPages) {
    var current = cat.startNum;

    if (totalPages <= 7) {
      var all = [];
      for (var i = 1; i <= totalPages; i++) all.push(i);
      return all;
    }

    if (current <= 4) return [1, 2, 3, 4, 5, '...', totalPages];

    if (current >= totalPages - 3) {
      return [1, '...', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }

    return [1, '...', current - 1, current, current + 1, '...', totalPages];
  }

  function goPage(page) {
    var totalPages = Math.max(1, Math.ceil(cat.total / cat.pageSize));
    if (page < 1 || page > totalPages || page === cat.startNum) return;
    cat.startNum = page;
    queryWords();
  }

  function showWordEmpty(title, desc) {
    catEls.emptyTitle.textContent = title;
    catEls.emptyDesc.textContent = desc || '';
    catEls.empty.hidden = false;
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      if (ch === '&') return '&amp;';
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '"') return '&quot;';
      return '&#39;';
    });
  }

  /* --------------------------------------------------------- 通用下拉组件 */

  function closeAllSelects(except) {
    Array.prototype.forEach.call(document.querySelectorAll('.cselect.is-open'), function (node) {
      if (node === except) return;
      node.classList.remove('is-open');
      var trigger = node.querySelector('.cselect-trigger');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', function (event) {
    if (!event.target.closest('.cselect')) closeAllSelects(null);
  });

  function chevronIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'cselect-chevron');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'm6 9 6 6 6-6');
    svg.appendChild(path);
    return svg;
  }

  /**
   * 通用下拉：既是展示也是选择入口
   * @param {Object} config items / value / tone / size / onChange
   */
  function createSelect(config) {
    var items = config.items || [];
    var current = config.value;
    var onChange = config.onChange || function () {};
    var tone = !!config.tone;

    var el = document.createElement('div');
    el.className = 'cselect'
      + (tone ? ' cselect--tone' : '')
      + (config.size === 'sm' ? ' cselect--sm' : '');

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'cselect-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    var valueEl = document.createElement('span');
    valueEl.className = 'cselect-value';

    trigger.appendChild(valueEl);
    trigger.appendChild(chevronIcon());

    var menu = document.createElement('div');
    menu.className = 'cselect-menu';
    menu.setAttribute('role', 'listbox');

    var optionEls = items.map(function (item) {
      var option = document.createElement('button');
      option.type = 'button';
      option.className = 'cselect-option';
      option.setAttribute('role', 'option');
      option.dataset.value = String(item.value);
      option.textContent = item.label;

      option.addEventListener('click', function () {
        close();
        setValue(item.value, true);
      });

      menu.appendChild(option);
      return option;
    });

    el.appendChild(trigger);
    el.appendChild(menu);

    function findItem(value) {
      for (var i = 0; i < items.length; i++) {
        if (String(items[i].value) === String(value)) return items[i];
      }
      return null;
    }

    function paint() {
      var item = findItem(current);
      valueEl.textContent = item ? item.label : '';

      optionEls.forEach(function (option) {
        var selected = option.dataset.value === String(current);
        option.classList.toggle('is-selected', selected);
        option.setAttribute('aria-selected', selected ? 'true' : 'false');
      });

      if (tone) {
        Array.prototype.slice.call(el.classList).forEach(function (name) {
          if (name.indexOf('tone-') === 0) el.classList.remove(name);
        });
        el.classList.add('tone-' + (current === null || current === undefined ? 'none' : current));
      }
    }

    function open() {
      closeAllSelects(el);
      el.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true');
    }

    function close() {
      el.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
    }

    function setValue(value, notify) {
      var changed = String(value) !== String(current);
      current = value;
      paint();
      if (changed && notify) onChange(value);
    }

    trigger.addEventListener('click', function (event) {
      event.stopPropagation();
      if (el.classList.contains('is-open')) close(); else open();
    });

    trigger.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        close();
        trigger.blur();
      }
    });

    paint();

    return {
      el: el,
      getValue: function () { return current; },
      setValue: function (value) { setValue(value, false); },
      close: close
    };
  }

  function mountSelect(container, config) {
    var select = createSelect(config);
    container.innerHTML = '';
    container.appendChild(select.el);
    return select;
  }

  /* ---------------------------------------------- 书籍与单词目录 事件绑定 */

  catEls.searchBtn.addEventListener('click', function () {
    cat.keyword = catEls.keyword.value.trim();
    cat.startNum = 1;
    if (cat.selected.length) queryWords();
  });

  catEls.keyword.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      catEls.searchBtn.click();
    }
  });

  function onFilterChange() {
    cat.startNum = 1;
    if (cat.selected.length) queryWords();
  }

  mountSelect(catEls.status, {
    items: [
      { value: '', label: '全部' },
      { value: '-1', label: '未学' },
      { value: '0', label: '记得' },
      { value: '1', label: '模糊' },
      { value: '2', label: '不记得' }
    ],
    value: '',
    onChange: function (value) {
      cat.status = value;
      onFilterChange();
    }
  });

  mountSelect(catEls.sortBy, {
    items: [
      { value: 1, label: '默认' },
      { value: 2, label: '按字母' }
    ],
    value: 1,
    onChange: function (value) {
      cat.sortBy = Number(value);
      onFilterChange();
    }
  });

  mountSelect(catEls.sortOrder, {
    items: [
      { value: 0, label: '正序' },
      { value: 1, label: '倒序' }
    ],
    value: 0,
    onChange: function (value) {
      cat.sortOrder = Number(value);
      onFilterChange();
    }
  });

  mountSelect(catEls.pageSize, {
    items: [5, 10, 20, 30, 50].map(function (num) {
      return { value: num, label: String(num) };
    }),
    value: 10,
    onChange: function (value) {
      cat.pageSize = Number(value);
      onFilterChange();
    }
  });

  catEls.clearBtn.addEventListener('click', function () {
    cat.selected = [];
    renderBookList();
    catEls.tbody.innerHTML = '';
    catEls.pager.innerHTML = '';
    catEls.total.textContent = '';
    showWordEmpty('还没有选择单词书', '在左侧勾选一本或多本单词书，右侧会显示其中的单词');
  });

  /* --------------------------------------------------------------- 背单词 */

  var study = {
    bookIds: [],
    initialized: false,
    size: 10,
    lastChipSize: 10,
    words: [],
    index: 0,
    locked: false,
    running: false,
    pendingStatus: null,
    submitting: false
  };

  var studyEls = {
    setup: document.getElementById('studySetup'),
    run: document.getElementById('studyRun'),
    done: document.getElementById('studyDone'),
    bookList: document.getElementById('studyBookList'),
    hint: document.getElementById('studyBookHint'),
    selectAll: document.getElementById('studySelectAll'),
    clearAll: document.getElementById('studyClearAll'),
    statTotal: document.getElementById('statTotal'),
    statLearned: document.getElementById('statLearned'),
    statRemain: document.getElementById('statRemain'),
    statBar: document.getElementById('statBar'),
    chips: document.getElementById('studySizeChips'),
    sizeCustom: document.getElementById('studySizeCustom'),
    sizeCustomWrap: document.getElementById('studySizeCustomWrap'),
    startBtn: document.getElementById('studyStartBtn'),
    progress: document.getElementById('studyProgress'),
    bar: document.getElementById('studyBar'),
    word: document.getElementById('studyWord'),
    meaning: document.getElementById('studyMeaning'),
    meaningGhost: document.getElementById('studyMeaningGhost'),
    showMeaning: document.getElementById('studyShowMeaning'),
    choices: document.getElementById('studyChoices'),
    choiceTip: document.getElementById('studyChoiceTip'),
    nextBtn: document.getElementById('studyNextBtn'),
    quit: document.getElementById('studyQuitBtn'),
    doneDesc: document.getElementById('studyDoneDesc'),
    again: document.getElementById('studyAgainBtn'),
    back: document.getElementById('studyBackBtn')
  };

  function showStudyPanel(name) {
    studyEls.setup.hidden = name !== 'setup';
    studyEls.run.hidden = name !== 'run';
    studyEls.done.hidden = name !== 'done';
  }

  function studyHint(text, type) {
    studyEls.hint.textContent = text;
    studyEls.hint.className = 'hint' + (type ? ' is-' + type : '');
  }

  /** 每次进入背单词视图：保证书籍 / 用户信息就绪后，渲染选择器 */
  async function openStudy() {
    if (study.running) {
      showStudyPanel('run');
      return;
    }

    showStudyPanel('setup');

    try {
      if (!state.books.length) state.books = (await Api.request('/book')) || [];
      if (!state.user) state.user = await Api.request('/user');
    } catch (e) {
      return; // 错误提示已统一弹出
    }

    ensureStudyDefaultSelection();
    renderStudyBooks();
  }

  /** 首次进入时默认选中 user.target 对应的书，没有就选第一本（只做一次，清空后不再自动补） */
  function ensureStudyDefaultSelection() {
    if (study.initialized) return;

    var books = state.books || [];
    if (!books.length) return;

    var targetBook = state.user ? findBookByValue(books, state.user.target) : null;
    study.bookIds = [targetBook ? targetBook.bookId : books[0].bookId];
    study.initialized = true;
  }

  function renderStudyBooks() {
    var books = state.books || [];

    if (!books.length) {
      studyEls.bookList.innerHTML = '<p class="hint is-error">系统中还没有单词书</p>';
      studyEls.startBtn.disabled = true;
      studyHint('请联系管理员录入单词书');
      return;
    }

    // 过滤掉已经被删掉的书籍 id
    study.bookIds = study.bookIds.filter(function (id) {
      return !!findBookByValue(books, id);
    });

    studyEls.bookList.innerHTML = '';

    books.forEach(function (book) {
      var checked = study.bookIds.indexOf(book.bookId) !== -1;

      var row = document.createElement('label');
      row.className = 'study-book' + (checked ? ' is-checked' : '');
      row.dataset.value = String(book.bookId);

      var box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'study-book-input';
      box.value = String(book.bookId);
      box.checked = checked;

      var mark = document.createElement('span');
      mark.className = 'study-book-mark';
      mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"'
        + ' stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';

      var name = document.createElement('span');
      name.className = 'study-book-name';
      name.textContent = book.bookName;

      row.appendChild(box);
      row.appendChild(mark);
      row.appendChild(name);

      if (book.target) {
        var tag = document.createElement('span');
        tag.className = 'study-book-tag';
        tag.textContent = book.target;
        row.appendChild(tag);
      }

      box.addEventListener('change', function () {
        toggleStudyBook(book.bookId, box.checked, row);
      });

      studyEls.bookList.appendChild(row);
    });

    updateStudyBookHint();
    refreshStudyStats();
  }

  /* --------------------------------------------------- 背单词进度统计 */

  var statsSeq = 0;

  function setStudyStats(total, learned) {
    var remain = Math.max(0, total - learned);

    studyEls.statTotal.textContent = String(total);
    studyEls.statLearned.textContent = String(learned);
    studyEls.statRemain.textContent = String(remain);
    studyEls.statBar.style.width = total > 0 ? (learned / total * 100) + '%' : '0%';
  }

  async function refreshStudyStats() {
    var ids = study.bookIds.slice();
    var seq = ++statsSeq;

    if (!ids.length) {
      setStudyStats(0, 0);
      return;
    }

    try {
      var total = await countQuery({ bookIds: ids });
      var unlearned = await countQuery({ bookIds: ids, status: -1 });
      if (seq !== statsSeq) return;
      setStudyStats(total, Math.max(0, total - unlearned));
    } catch (e) {
      // 错误提示已由 Api.request 统一弹出
    }
  }

  function toggleStudyBook(bookId, checked, row) {
    var index = study.bookIds.indexOf(bookId);

    if (checked && index === -1) study.bookIds.push(bookId);
    if (!checked && index !== -1) study.bookIds.splice(index, 1);

    row.classList.toggle('is-checked', checked);
    updateStudyBookHint();
    refreshStudyStats();
  }

  function updateStudyBookHint() {
    var picked = (state.books || []).filter(function (book) {
      return study.bookIds.indexOf(book.bookId) !== -1;
    });

    if (!picked.length) {
      studyHint('还没有选择单词书', 'error');
      studyEls.startBtn.disabled = true;
      return;
    }

    studyEls.startBtn.disabled = false;
    studyHint('已选 ' + picked.length + ' 本：' + picked.map(function (b) {
      return b.bookName;
    }).join('、'), 'ok');
  }

  studyEls.selectAll.addEventListener('click', function () {
    study.bookIds = (state.books || []).map(function (book) {
      return book.bookId;
    });
    renderStudyBooks();
  });

  studyEls.clearAll.addEventListener('click', function () {
    study.bookIds = [];
    renderStudyBooks();
  });

  function findBookByValue(books, value) {
    for (var i = 0; i < books.length; i++) {
      if (String(books[i].bookId) === String(value)) return books[i];
    }
    return null;
  }

  /** 「我的」里换了当前书时，把背单词的选中项同步成那一本（未开始时才同步） */
  function syncStudyBook(bookId, bookName) {
    if (study.running) return;
    study.bookIds = [Number(bookId)];
    study.initialized = true;
    renderStudyBooks();
    studyHint('已选 1 本：' + bookName, 'ok');
  }

  var MAX_STUDY_SIZE = 100;

  studyEls.chips.addEventListener('click', function (event) {
    var chip = event.target.closest('.chip[data-size]');
    if (!chip) return;

    Array.prototype.forEach.call(studyEls.chips.querySelectorAll('.chip[data-size]'), function (item) {
      item.classList.toggle('is-active', item === chip);
    });

    study.size = Number(chip.dataset.size);
    study.lastChipSize = study.size;

    // 选预设数量就清空自定义框
    studyEls.sizeCustom.value = '';
    studyEls.sizeCustomWrap.classList.remove('is-active');
  });

  studyEls.sizeCustom.addEventListener('input', function () {
    var raw = studyEls.sizeCustom.value.replace(/\D/g, '');

    if (raw.length > 3) raw = raw.slice(0, 3);
    if (raw !== studyEls.sizeCustom.value) studyEls.sizeCustom.value = raw;

    var value = Number(raw);

    if (raw !== '' && value > 0) {
      if (value > MAX_STUDY_SIZE) {
        value = MAX_STUDY_SIZE;
        studyEls.sizeCustom.value = String(MAX_STUDY_SIZE);
      }
      study.size = value;
      studyEls.sizeCustomWrap.classList.add('is-active');
      Array.prototype.forEach.call(studyEls.chips.querySelectorAll('.chip[data-size]'), function (item) {
        item.classList.remove('is-active');
      });
      return;
    }

    // 清空后回落到上一次的预设数量
    study.size = study.lastChipSize;
    studyEls.sizeCustomWrap.classList.remove('is-active');
    Array.prototype.forEach.call(studyEls.chips.querySelectorAll('.chip[data-size]'), function (item) {
      item.classList.toggle('is-active', Number(item.dataset.size) === study.lastChipSize);
    });
  });

  studyEls.sizeCustom.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      studyEls.sizeCustom.blur();
      startStudy();
    }
  });

  studyEls.startBtn.addEventListener('click', startStudy);
  studyEls.again.addEventListener('click', startStudy);
  studyEls.showMeaning.addEventListener('click', revealMeaning);

  studyEls.back.addEventListener('click', function () {
    showStudyPanel('setup');
  });

  studyEls.choices.addEventListener('click', function (event) {
    var choice = event.target.closest('.choice');
    if (!choice) return;
    pickChoice(Number(choice.dataset.status), choice);
  });

  studyEls.nextBtn.addEventListener('click', submitChoice);

  studyEls.quit.addEventListener('click', async function () {
    var confirmed = await openConfirm({
      title: '结束本轮背诵？',
      desc: '已提交的记忆状态会保留，没背到的单词维持原来的状态。',
      confirmText: '结束'
    });
    if (!confirmed) return;
    study.running = false;
    showStudyPanel('setup');
  });

  async function startStudy() {
    var bookIds = study.bookIds.slice();
    if (!bookIds.length) {
      Api.toast('请至少选择一本单词书', true);
      return;
    }

    var size = Number(study.size);
    if (!size || size < 1) {
      Api.toast('请输入本次背诵数量', true);
      studyEls.sizeCustom.focus();
      return;
    }
    if (size > MAX_STUDY_SIZE) size = MAX_STUDY_SIZE;

    studyEls.startBtn.disabled = true;
    studyEls.startBtn.textContent = '准备中…';

    try {
      var data = await Api.request('/study', {
        method: 'POST',
        body: {
          bookIds: bookIds,
          size: size
        }
      });

      // 后端 POST /study 返回 List<Word>，data 本身就是数组，元素形如
      // { wordId, word, chinese, bookId }；只保留能用于提交的项
      var list = (Array.isArray(data) ? data : []).filter(function (item) {
        return item && item.wordId !== null && item.wordId !== undefined;
      });

      if (!list.length) {
        Api.toast('已完成本书单词的背诵，请换一本书再试', true);
        return;
      }

      study.words = list;
      study.index = 0;
      study.locked = false;
      study.pendingStatus = null;
      study.submitting = false;
      study.running = true;
      showStudyPanel('run');
      renderStudyWord();
    } catch (e) {
      // 错误信息已由 Api.request 在屏幕上方提示
    } finally {
      studyEls.startBtn.disabled = false;
      studyEls.startBtn.textContent = '开始背单词';
    }
  }

  function renderStudyWord() {
    var word = study.words[study.index];
    if (!word) {
      finishStudy();
      return;
    }

    study.pendingStatus = null;
    study.submitting = false;

    studyEls.word.textContent = word.word || '—';
    studyEls.meaning.textContent = word.chinese || '（暂无释义）';
    hideMeaning();

    Array.prototype.forEach.call(studyEls.choices.querySelectorAll('.choice'), function (item) {
      item.classList.remove('is-selected');
    });
    setChoicesDisabled(false);

    var isLast = study.index === study.words.length - 1;
    studyEls.nextBtn.textContent = isLast ? '完成本轮' : '下一题';
    studyEls.nextBtn.disabled = true;
    setChoiceTip('选一个记忆状态，再点「' + (isLast ? '完成本轮' : '下一题') + '」');

    studyEls.progress.textContent = (study.index + 1) + ' / ' + study.words.length;
    studyEls.bar.style.width = (study.index / study.words.length * 100) + '%';
  }

  function setChoiceTip(text) {
    studyEls.choiceTip.textContent = text;
  }

  function statusLabel(status) {
    if (status === 0) return '记得';
    if (status === 1) return '模糊';
    return '不记得';
  }

  /** 只记下选择并显示中文，不发请求；点「下一题」才提交 */
  function pickChoice(status, choiceEl) {
    if (study.submitting) return;

    study.pendingStatus = status;

    Array.prototype.forEach.call(studyEls.choices.querySelectorAll('.choice'), function (item) {
      item.classList.toggle('is-selected', item === choiceEl);
    });

    revealMeaning();
    studyEls.nextBtn.disabled = false;
    setChoiceTip('已选「' + statusLabel(status) + '」，可以随时改选，确认后点「' + studyEls.nextBtn.textContent + '」');
  }

  async function submitChoice() {
    if (study.submitting || study.pendingStatus === null) return;

    var word = study.words[study.index];
    if (!word) return;

    study.submitting = true;
    studyEls.nextBtn.disabled = true;
    studyEls.nextBtn.textContent = '保存中…';
    setChoicesDisabled(true);

    try {
      await Api.request('/study', {
        method: 'PUT',
        params: { wordId: word.wordId, status: study.pendingStatus }
      });
    } catch (e) {
      // 保存失败：停在当前单词，保留选择让用户重试（错误提示已自动弹出）
      study.submitting = false;
      setChoicesDisabled(false);
      studyEls.nextBtn.disabled = false;
      studyEls.nextBtn.textContent = study.index === study.words.length - 1 ? '完成本轮' : '下一题';
      setChoiceTip('保存失败，请再点一次重试');
      return;
    }

    study.submitting = false;
    study.pendingStatus = null;
    study.index += 1;

    if (study.index >= study.words.length) {
      finishStudy();
    } else {
      renderStudyWord();
    }
  }

  function revealMeaning() {
    studyEls.meaning.classList.remove('is-hidden');
    studyEls.meaningGhost.hidden = true;
    studyEls.showMeaning.hidden = true;
  }

  function hideMeaning() {
    studyEls.meaning.classList.add('is-hidden');
    studyEls.meaningGhost.hidden = false;
    studyEls.showMeaning.hidden = false;
  }

  function setChoicesDisabled(disabled) {
    Array.prototype.forEach.call(studyEls.choices.querySelectorAll('.choice'), function (item) {
      item.disabled = disabled;
    });
  }

  function finishStudy() {
    study.running = false;
    studyEls.bar.style.width = '100%';
    studyEls.doneDesc.textContent = '本轮共背诵 ' + study.words.length + ' 个单词';
    showStudyPanel('done');
    refreshStudyStats();   // 背完后刷新「已背 / 未背」
  }

  /* ------------------------------------------------------------------ 启动 */

  loadProfile();
})();
