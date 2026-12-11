/* ==========================================================================
   单词组记 · 考试模块
   依赖 js/api.js 暴露的 window.Api（含统一 toast）
   后端契约：
     GET  /test/findAllTest              -> Test[]
     GET  /test/{testId}                 -> { test, testItems }
     POST /test/createTest               -> { test, testItems }
     PUT  /test/submitAnswer?option=&testItemId=&testId=
     PUT  /test/finishTest?testId=       -> 分数(Double)
   ========================================================================== */

(function () {
  'use strict';

  var OPTION_KEYS = ['A', 'B', 'C', 'D'];

  var state = {
    tests: [],
    books: null,
    activeId: null,
    run: null,
    timerId: null,
    noticeResolve: null,
    confirmResolve: null
  };

  var els = {};

  function $(id) { return document.getElementById(id); }

  /* -------------------------------------------------------------- 小工具 */

  function pad(value) { return value < 10 ? '0' + value : String(value); }

  function escapeHtml(text) {
    return String(text === null || text === undefined ? '' : text).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  /** 解析后端 LocalDateTime（2026-12-07T20:27:39 或 2026-12-07 20:27:39） */
  function parseDT(text) {
    if (!text) return null;
    var date = new Date(String(text).replace(' ', 'T').replace(/\.\d+$/, ''));
    return isNaN(date.getTime()) ? null : date;
  }

  function fmtDT(date) {
    if (!date) return '—';
    return date.getFullYear() + '/' + pad(date.getMonth() + 1) + '/' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function toInt(value) {
    var n = parseInt(String(value || '').trim(), 10);
    return isNaN(n) ? 0 : n;
  }

  /** 后端 selectTestItems 用 resultType 映射，option_a~d 可能落到 options 之外 */
  function getOptions(raw) {
    if (raw && Array.isArray(raw.options) && raw.options.length >= 2) return raw.options;
    if (raw && raw.optionA !== undefined && raw.optionA !== null) {
      return [raw.optionA, raw.optionB, raw.optionC, raw.optionD];
    }
    return null;
  }

  function isEnded(test) {
    if (!test) return true;
    if (test.status === 1) return true;
    var deadline = parseDT(test.deadline);
    return !!(deadline && deadline.getTime() <= Date.now());
  }

  /* -------------------------------------------------------------- 弹窗 */

  function notice(title, desc, okText) {
    return new Promise(function (resolve) {
      els.noticeTitle.textContent = title;
      els.noticeDesc.textContent = desc;
      els.noticeOk.textContent = okText || '确定';
      els.notice.hidden = false;
      state.noticeResolve = function () {
        els.notice.hidden = true;
        state.noticeResolve = null;
        resolve();
      };
    });
  }

  function confirmDialog(title, desc, okText) {
    return new Promise(function (resolve) {
      els.confirmTitle.textContent = title;
      els.confirmDesc.textContent = desc;
      els.confirmOk.textContent = okText || '确定';
      els.confirm.hidden = false;
      state.confirmResolve = function (result) {
        els.confirm.hidden = true;
        state.confirmResolve = null;
        resolve(result);
      };
    });
  }

  function closeModalByBackdrop(event, modal) {
    if (event.target === modal) modal.hidden = true;
  }

  /* -------------------------------------------------------------- 列表 */

  async function loadTests() {
    try {
      var list = await Api.request('/test/findAllTest', { silent: true });
      state.tests = (list || []).slice().sort(function (a, b) {
        var sa = parseDT(a.start), sb = parseDT(b.start);
        return (sb ? sb.getTime() : 0) - (sa ? sa.getTime() : 0);
      });
      renderList();
    } catch (error) {
      state.tests = [];
      els.count.textContent = '—';
      els.list.innerHTML = '<p class="exam-list-empty">加载失败：' + escapeHtml(error.message) + '</p>';
    }
  }

  function renderList() {
    els.count.textContent = state.tests.length ? state.tests.length + ' 场' : '—';

    if (!state.tests.length) {
      els.list.innerHTML = '<p class="exam-list-empty">还没有创建过考试<br>点击下方按钮，从单词书里抽题开始</p>';
      return;
    }

    els.list.innerHTML = state.tests.map(function (test) {
      var ended = isEnded(test);
      var hasScore = ended && test.score !== null && test.score !== undefined;
      var scoreText = hasScore ? String(Math.round(test.score)) : '—';

      return '' +
        '<article class="exam-item' + (test.testId === state.activeId ? ' is-active' : '') + '"' +
        ' data-id="' + test.testId + '" data-ended="' + (ended ? '1' : '0') + '">' +
          '<div class="exam-item-main">' +
            '<div class="exam-item-top">' +
              '<span class="exam-item-name">' + escapeHtml(test.testName || ('考试 #' + test.testId)) + '</span>' +
              '<span class="exam-status ' + (ended ? 'is-done' : 'is-live') + '">' + (ended ? '已结束' : '进行中') + '</span>' +
            '</div>' +
            '<p class="exam-item-meta">创建 ' + fmtDT(parseDT(test.start)) +
              ' · 时长 ' + (test.duration || 0) + ' 分钟 · ' + (test.size || 0) + ' 题</p>' +
          '</div>' +
          '<div class="exam-item-side">' +
            '<div class="exam-item-tools">' +
              '<button class="exam-item-tool is-danger" type="button" data-action="delete" title="删除">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"' +
                ' stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M4.5 6.5h15"></path><path d="M9 6.5V4.8h6v1.7"></path>' +
                '<path d="M6.5 6.5 7.4 20h9.2l.9-13.5"></path>' +
                '</svg>' +
              '</button>' +
            '</div>' +
            '<span class="exam-item-score' + (hasScore ? '' : ' is-muted') + '">' + scoreText + '</span>' +
            '<button class="btn btn-sm ' + (ended ? 'btn-ghost' : 'btn-primary') + '" type="button"' +
              ' data-action="' + (ended ? 'detail' : 'resume') + '">' + (ended ? '考试信息' : '返回考试') + '</button>' +
          '</div>' +
        '</article>';
    }).join('');
  }

  /* -------------------------------------------------------------- 删除 */

  async function deleteTest(testId) {
    var test = state.tests.filter(function (item) { return item.testId === testId; })[0];
    var ok = await confirmDialog(
      '删除考试',
      '「' + ((test && test.testName) || '这场考试') + '」的题目与成绩会一并删除，且无法恢复。',
      '删除'
    );
    if (!ok) return;

    try {
      // 后端接口是 @DeleteMapping + Integer testId（查询参数），不是路径变量
      await Api.request('/test', { method: 'DELETE', params: { testId: testId }, silent: true });
      Api.toast('已删除考试');

      if (state.activeId === testId) {
        state.activeId = null;
        els.detailEmpty.hidden = false;
        els.detailBody.hidden = true;
        els.detailPending.hidden = true;
      }
      await loadTests();
    } catch (error) {
      Api.toast(error.message || '删除失败', true);
    }
  }

  /* -------------------------------------------------------------- 详情 */

  function renderPending(test) {
    els.detailEmpty.hidden = true;
    els.detailBody.hidden = true;
    els.detailPending.hidden = false;
    els.pendingTitle.textContent = '这场考试还没有结束';
    els.pendingDesc.textContent = '「' + (test.testName || '考试 #' + test.testId) +
      '」仍在计时中，点击左侧的「返回考试」可以继续作答。';
  }

  function renderDetail(info) {
    var test = info.test || {};
    var items = info.testItems || [];

    els.detailEmpty.hidden = true;
    els.detailPending.hidden = true;
    els.detailBody.hidden = false;

    var answered = items.filter(function (item) {
      return item.userAns !== null && item.userAns !== undefined;
    }).length;

    els.summary.innerHTML = '' +
      '<div class="exam-summary-top">' +
        '<div>' +
          '<h3 class="exam-summary-name">' + escapeHtml(test.testName || ('考试 #' + test.testId)) + '</h3>' +
          '<p class="exam-summary-sub">已结束 · ' + items.length + ' 道题 · 限时 ' + (test.duration || 0) + ' 分钟</p>' +
        '</div>' +
        '<div class="exam-score-badge">' +
          '<span class="exam-score-num">' + (test.score === null || test.score === undefined ? '—' : Math.round(test.score)) + '</span>' +
          '<span class="exam-score-unit">分</span>' +
        '</div>' +
      '</div>' +
      '<dl class="exam-summary-grid">' +
        '<div><dt>创建时间</dt><dd>' + fmtDT(parseDT(test.start)) + '</dd></div>' +
        '<div><dt>结束时间</dt><dd>' + fmtDT(parseDT(test.deadline)) + '</dd></div>' +
        '<div><dt>题目数量</dt><dd>' + (test.size || items.length) + ' 题</dd></div>' +
        '<div><dt>作答情况</dt><dd>' + answered + ' / ' + items.length + ' 已作答</dd></div>' +
      '</dl>';

    els.qCount.textContent = items.length + ' 题';
    els.qList.innerHTML = items.map(renderQuestion).join('');
  }

  function renderQuestion(item, index) {
    var options = getOptions(item);
    var right = item.rightAns;
    var mine = item.userAns;

    var optionsHtml;
    if (!options) {
      optionsHtml = '<p class="q-missing">选项数据缺失：后端 selectTestItems 没有把 option_a~option_d 映射到 options</p>';
    } else {
      optionsHtml = '<div class="q-opts">' + options.slice(0, 4).map(function (text, key) {
        var picked = mine !== null && mine !== undefined && mine === key;
        var cls = picked ? (mine === right ? ' is-pick-ok' : ' is-pick-bad') : '';
        return '<div class="q-opt' + cls + '">' +
          '<span class="q-opt-key">' + OPTION_KEYS[key] + '.</span>' +
          '<span class="q-opt-text">' + escapeHtml(text) + '</span>' +
          (picked ? '<span class="q-opt-tag">你的答案</span>' : '') +
        '</div>';
      }).join('') + '</div>';
    }

    var answerHtml = '';
    if (options && right !== null && right !== undefined && options[right] !== undefined) {
      answerHtml = '<p class="q-answer">正确答案：' + OPTION_KEYS[right] + '. ' + escapeHtml(options[right]) +
        (mine === null || mine === undefined ? '<span class="q-unanswered">未作答</span>' : '') + '</p>';
    }

    return '<article class="q-card">' +
      '<div class="q-head"><span class="q-no">第 ' + (index + 1) + ' 题</span></div>' +
      '<p class="q-text">' + escapeHtml(item.problem || '') + '</p>' +
      optionsHtml + answerHtml +
    '</article>';
  }

  async function selectTest(testId, silent) {
    state.activeId = testId;
    renderList();

    var info;
    try {
      info = await Api.request('/test/' + testId, { silent: true });
    } catch (error) {
      if (!silent) Api.toast(error.message, true);
      return null;
    }

    if (!info || !info.test) return null;

    if (!isEnded(info.test)) {
      renderPending(info.test);
    } else {
      renderDetail(info);
    }
    return info;
  }

  /* -------------------------------------------------------------- 创建 */

  async function openCreate() {
    els.nameInput.value = '';
    els.enInput.value = '5';
    els.cnInput.value = '5';
    els.durInput.value = '10';
    els.createModal.hidden = false;

    if (state.books) {
      renderBookPicker();
      return;
    }

    els.bookPicker.innerHTML = '<p class="field-hint">正在加载单词书…</p>';
    try {
      state.books = (await Api.request('/book', { silent: true })) || [];
    } catch (error) {
      els.bookPicker.innerHTML = '<p class="field-hint">加载失败：' + escapeHtml(error.message) + '</p>';
      return;
    }
    renderBookPicker();
  }

  function renderBookPicker() {
    if (!state.books.length) {
      els.bookPicker.innerHTML = '<p class="field-hint">没有可用的单词书</p>';
      return;
    }
    els.bookPicker.innerHTML = state.books.map(function (book) {
      return '<label class="exam-book-option">' +
        '<input type="checkbox" value="' + book.bookId + '" checked>' +
        '<span>' + escapeHtml(book.bookName) + '</span>' +
        '<span class="exam-book-target">' + escapeHtml(book.target || '') + '</span>' +
      '</label>';
    }).join('');
  }

  async function submitCreate() {
    var bookIds = Array.prototype.slice.call(
      els.bookPicker.querySelectorAll('input[type="checkbox"]:checked')
    ).map(function (input) { return Number(input.value); });

    var enSize = toInt(els.enInput.value);
    var cnSize = toInt(els.cnInput.value);
    var duration = toInt(els.durInput.value);

    if (!bookIds.length) { Api.toast('请至少选择一本单词书', true); return; }
    if (enSize < 0 || cnSize < 0) { Api.toast('题目数量不能为负数', true); return; }
    if (enSize + cnSize <= 0) { Api.toast('至少出 1 道题', true); return; }
    if (duration <= 0) { Api.toast('考试时长至少 1 分钟', true); return; }

    var body = {
      enSize: enSize,
      cnSize: cnSize,
      bookIds: bookIds,
      duration: duration
    };
    var name = els.nameInput.value.trim();
    if (name) body.testName = name;

    els.createSubmit.disabled = true;
    els.createSubmit.textContent = '创建中…';

    try {
      var info = await Api.request('/test/createTest', { method: 'POST', body: body });
      els.createModal.hidden = true;
      await loadTests();
      if (info && info.test && info.testItems && info.testItems.length) {
        state.activeId = info.test.testId;
        renderList();
        openRunner(info);
      }
    } catch (error) {
      /* api.js 已统一提示 */
    } finally {
      els.createSubmit.disabled = false;
      els.createSubmit.textContent = '创建并开始';
    }
  }

  /* -------------------------------------------------------------- 答题 */

  function openRunner(info) {
    var items = (info.testItems || []).slice().sort(function (a, b) {
      return a.testItemId - b.testItemId;
    });

    if (!items.length) {
      notice('题目为空', '这场考试没有题目，无法作答。', '知道了');
      return;
    }

    var missing = items.some(function (item) { return !getOptions(item); });
    if (missing) {
      notice('题目选项缺失',
        '后端读取题目时没有把 option_a~option_d 映射成 options 数组，选项无法显示。' +
        '需要给 TestItemMapper 的 selectTestItems 加上 resultMap 后再试。', '知道了');
      return;
    }

    var answers = {};
    items.forEach(function (item) {
      if (item.userAns !== null && item.userAns !== undefined) {
        answers[item.testItemId] = item.userAns;
      }
    });

    state.run = {
      test: info.test,
      items: items,
      index: 0,
      answers: answers,
      deadline: parseDT(info.test.deadline),
      done: false
    };

    els.run.hidden = false;
    renderRun();
    startTimer();
  }

  function closeRunner() {
    stopTimer();
    els.run.hidden = true;
    state.run = null;
  }

  function currentItem() {
    var run = state.run;
    if (!run) return null;
    return run.items[run.index];
  }

  function renderRun() {
    var run = state.run;
    if (!run) return;

    var item = currentItem();
    var options = getOptions(item);
    var total = run.items.length;

    els.runName.textContent = run.test.testName || ('考试 #' + run.test.testId);
    els.runMeta.textContent = '第 ' + (run.index + 1) + ' / ' + total + ' 题';
    els.runBar.style.width = ((run.index + 1) / total * 100).toFixed(1) + '%';
    els.qIndex.textContent = '第 ' + (run.index + 1) + ' 题';
    els.qText.textContent = item.problem || '';

    var picked = run.answers[item.testItemId];
    els.opts.innerHTML = options.slice(0, 4).map(function (text, key) {
      return '<button class="exam-opt' + (picked === key ? ' is-picked' : '') + '" type="button" data-opt="' + key + '">' +
        '<span class="exam-opt-key">' + OPTION_KEYS[key] + '</span>' +
        '<span class="exam-opt-text">' + escapeHtml(text) + '</span>' +
      '</button>';
    }).join('');

    els.prev.disabled = run.index === 0;
    els.next.textContent = run.index === total - 1 ? '提交试卷' : '下一题';
  }

  function pickOption(key) {
    var run = state.run;
    if (!run || run.done) return;
    var item = currentItem();
    run.answers[item.testItemId] = key;

    Array.prototype.forEach.call(els.opts.querySelectorAll('.exam-opt'), function (button) {
      button.classList.toggle('is-picked', Number(button.dataset.opt) === key);
    });
  }

  /** 把当前题的答案提交到后端；单条 PUT，失败不阻塞翻页 */
  async function submitCurrent(quiet) {
    var run = state.run;
    if (!run || run.done) return;

    var item = currentItem();
    var option = run.answers[item.testItemId];
    if (option === undefined || option === null) return;

    try {
      await Api.request('/test/submitAnswer', {
        method: 'PUT',
        params: { option: option, testItemId: item.testItemId, testId: run.test.testId },
        silent: true
      });
    } catch (error) {
      var message = String(error.message || '');
      if (message.indexOf('结束') >= 0) {
        if (!quiet) Api.toast(message, true);
        await finishRun(true, '考试已经结束，已为你结算分数');
        return;
      }
      if (!quiet) Api.toast(message, true);
    }
  }

  async function move(step) {
    var run = state.run;
    if (!run || run.done) return;

    var target = run.index + step;
    if (target < 0 || target >= run.items.length) return;

    if (step > 0 && run.answers[currentItem().testItemId] === undefined) {
      Api.toast('请先选择一个答案');
      return;
    }

    await submitCurrent(false);
    if (!state.run || state.run.done) return;

    state.run.index = target;
    renderRun();
  }

  /* -------------------------------------------------------------- 计时 */

  function startTimer() {
    stopTimer();
    updateTimer();
    state.timerId = setInterval(updateTimer, 1000);
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function updateTimer() {
    var run = state.run;
    if (!run) return;

    if (!run.deadline) {
      els.timer.textContent = '--:--';
      return;
    }

    var remain = run.deadline.getTime() - Date.now();
    if (remain <= 0) {
      els.timer.textContent = '00:00';
      els.timer.classList.add('is-urgent');
      stopTimer();
      if (!run.done) finishRun(true, '考试时间已到，已为你自动交卷');
      return;
    }

    els.timer.classList.toggle('is-urgent', remain <= 60000);

    var seconds = Math.floor(remain / 1000);
    var hours = Math.floor(seconds / 3600);
    var minutes = Math.floor((seconds % 3600) / 60);
    var rest = seconds % 60;

    els.timer.textContent = hours > 0
      ? pad(hours) + ':' + pad(minutes) + ':' + pad(rest)
      : pad(minutes) + ':' + pad(rest);
  }

  /* -------------------------------------------------------------- 交卷 */

  async function finishRun(auto, desc) {
    var run = state.run;
    if (!run || run.done) return;

    run.done = true;
    stopTimer();

    var score;
    try {
      score = await Api.request('/test/finishTest', {
        method: 'PUT',
        params: { testId: run.test.testId },
        silent: true
      });
    } catch (error) {
      var message = String(error.message || '交卷失败');
      run.done = false;
      Api.toast(message, true);

      // 成绩已被结算过（例如刷新页面时后端已自动算分），直接回到详情
      if (message.indexOf('已经存在') >= 0) {
        var existedId = run.test.testId;
        closeRunner();
        await loadTests();
        state.activeId = existedId;
        renderList();
        await selectTest(existedId, true);
        return;
      }

      startTimer();
      return;
    }

    var rounded = Math.round(Number(score));
    if (isNaN(rounded)) rounded = 0;

    els.scoreDesc.textContent = desc || '本次考试得分';
    els.scoreValue.textContent = String(rounded);
    els.score.hidden = false;
  }

  async function onScoreConfirmed() {
    els.score.hidden = true;

    var testId = state.run ? state.run.test.testId : state.activeId;
    closeRunner();

    await loadTests();
    if (testId) {
      state.activeId = testId;
      renderList();
      await selectTest(testId, true);
    }
  }

  /** 退出答题：只关闭浮层，不结束考试（服务端 deadline 不变） */
  async function quitRunner() {
    var run = state.run;
    if (!run || run.done) return;

    var testId = run.test.testId;
    var yes = await confirmDialog(
      '退出考试',
      '退出后这场考试仍在计时，已提交的答案会保留。稍后可以在列表里点「返回考试」继续作答。',
      '退出'
    );
    if (!yes) return;
    if (!state.run || state.run.done) return;   // 等待期间可能已被自动交卷

    await submitCurrent(true);                   // 把当前题的选择也提交掉，避免丢答案
    if (!state.run || state.run.done) return;

    closeRunner();

    await loadTests();
    state.activeId = testId;
    renderList();
    await selectTest(testId, true);
  }

  /* -------------------------------------------------------------- 交互绑定 */

  function bind() {
    els.createBtn.addEventListener('click', openCreate);
    els.createCancel.addEventListener('click', function () { els.createModal.hidden = true; });
    els.createModal.addEventListener('click', function (event) { closeModalByBackdrop(event, els.createModal); });
    els.createSubmit.addEventListener('click', submitCreate);

    els.list.addEventListener('click', async function (event) {
      var card = event.target.closest('.exam-item');
      if (!card) return;

      var testId = Number(card.dataset.id);
      var button = event.target.closest('button[data-action]');

      if (!button) {
        if (card.dataset.ended === '1') {
          await selectTest(testId);
        } else {
          state.activeId = testId;
          renderList();
          renderPending(state.tests.filter(function (item) { return item.testId === testId; })[0] || { testId: testId });
        }
        return;
      }

      if (button.dataset.action === 'delete') {
        await deleteTest(testId);
        return;
      }

      if (button.dataset.action === 'detail') {
        await selectTest(testId);
        return;
      }

      // 返回考试：二次校验状态
      var info;
      try {
        info = await Api.request('/test/' + testId, { silent: true });
      } catch (error) {
        Api.toast(error.message, true);
        return;
      }
      if (!info || !info.test) return;

      if (isEnded(info.test)) {
        await notice('考试已经结束', '这场考试已经结束，请刷新页面查看最新的考试成绩。', '确定');
        await loadTests();
        return;
      }
      openRunner(info);
    });

    els.opts.addEventListener('click', function (event) {
      var button = event.target.closest('.exam-opt');
      if (!button) return;
      pickOption(Number(button.dataset.opt));
    });

    els.prev.addEventListener('click', function () { move(-1); });
    els.quit.addEventListener('click', function () { quitRunner(); });
    els.next.addEventListener('click', function () {
      var run = state.run;
      if (!run || run.done) return;

      if (run.index === run.items.length - 1) {
        if (run.answers[currentItem().testItemId] === undefined) {
          Api.toast('请先选择一个答案');
          return;
        }
        confirmDialog('提交试卷', '提交后将立即计算分数，答案不能再修改。', '提交').then(function (yes) {
          if (!yes) return;
          submitCurrent(true).then(function () {
            if (state.run && !state.run.done) finishRun(false, '');
          });
        });
        return;
      }
      move(1);
    });

    els.noticeOk.addEventListener('click', function () {
      if (state.noticeResolve) state.noticeResolve();
    });
    els.notice.addEventListener('click', function (event) {
      if (event.target === els.notice && state.noticeResolve) state.noticeResolve();
    });

    els.confirmOk.addEventListener('click', function () {
      if (state.confirmResolve) state.confirmResolve(true);
    });
    els.confirmCancel.addEventListener('click', function () {
      if (state.confirmResolve) state.confirmResolve(false);
    });
    els.confirm.addEventListener('click', function (event) {
      if (event.target === els.confirm && state.confirmResolve) state.confirmResolve(false);
    });

    els.scoreOk.addEventListener('click', onScoreConfirmed);

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (!els.createModal.hidden) els.createModal.hidden = true;
    });
  }

  /* -------------------------------------------------------------- 对外接口 */

  function open() {
    loadTests();
  }

  function init() {
    els.list = $('examList');
    els.count = $('examCount');
    els.createBtn = $('examCreateBtn');

    els.detailEmpty = $('examDetailEmpty');
    els.detailPending = $('examDetailPending');
    els.detailBody = $('examDetailBody');
    els.pendingTitle = $('examPendingTitle');
    els.pendingDesc = $('examPendingDesc');
    els.summary = $('examSummary');
    els.qCount = $('examQuestionCount');
    els.qList = $('examQuestionList');

    els.run = $('examRun');
    els.runName = $('examRunName');
    els.runMeta = $('examRunMeta');
    els.timer = $('examTimer');
    els.runBar = $('examRunBar');
    els.qIndex = $('examQIndex');
    els.qText = $('examQText');
    els.opts = $('examOpts');
    els.prev = $('examPrevBtn');
    els.next = $('examNextBtn');
    els.quit = $('examQuitBtn');

    els.createModal = $('examCreateModal');
    els.bookPicker = $('examBookPicker');
    els.nameInput = $('examNameInput');
    els.enInput = $('examEnSize');
    els.cnInput = $('examCnSize');
    els.durInput = $('examDuration');
    els.createSubmit = $('examCreateSubmit');
    els.createCancel = $('examCreateCancel');

    els.notice = $('examNoticeModal');
    els.noticeTitle = $('examNoticeTitle');
    els.noticeDesc = $('examNoticeDesc');
    els.noticeOk = $('examNoticeOk');

    els.confirm = $('examConfirmModal');
    els.confirmTitle = $('examConfirmTitle');
    els.confirmDesc = $('examConfirmDesc');
    els.confirmOk = $('examConfirmOk');
    els.confirmCancel = $('examConfirmCancel');

    els.score = $('examScoreModal');
    els.scoreValue = $('examScoreValue');
    els.scoreDesc = $('examScoreDesc');
    els.scoreOk = $('examScoreOk');

    if (!els.list) return;
    bind();
  }

  window.ExamPage = { open: open, reload: loadTests };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
