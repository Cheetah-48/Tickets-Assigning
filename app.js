(function () {
  "use strict";

  var DEFAULT_BASE_URL = "https://apikbocwwb.karnataka.gov.in/api/backoffice/ticket";
  var STATUSES = [
    { id: 1, name: "Open" },
    { id: 2, name: "Replied" },
    { id: 3, name: "Waiting For Reply" },
    { id: 4, name: "Closed" },
    { id: 5, name: "Resolved" }
  ];

  var state = {
    token: "",
    baseUrl: DEFAULT_BASE_URL,
    users: [],
    filteredUsers: [],
    sourceUserId: "",
    targetUserId: "",
    statusCounts: {},
    selectedStatus: "",
    tickets: [],
    selectedTickets: [],
    isAssigning: false,
    isLoadingCounts: false,
    isFetchingTickets: false,
    loggedInEmail: ""
  };

  var els = {
    connectionForm: document.getElementById("connectionForm"),
    baseUrlInput: document.getElementById("baseUrlInput"),
    emailInput: document.getElementById("emailInput"),
    passwordInput: document.getElementById("passwordInput"),
    loadUsersButton: document.getElementById("loadUsersButton"),
    logoutButton: document.getElementById("logoutButton"),
    connectionState: document.getElementById("connectionState"),
    userCountLabel: document.getElementById("userCountLabel"),
    userSearchInput: document.getElementById("userSearchInput"),
    sourceUserSelect: document.getElementById("sourceUserSelect"),
    refreshCountsButton: document.getElementById("refreshCountsButton"),
    statusGrid: document.getElementById("statusGrid"),
    availableCountLabel: document.getElementById("availableCountLabel"),
    transferCountInput: document.getElementById("transferCountInput"),
    previewButton: document.getElementById("previewButton"),
    ticketTableBody: document.getElementById("ticketTableBody"),
    targetUserSelect: document.getElementById("targetUserSelect"),
    summarySource: document.getElementById("summarySource"),
    summaryTarget: document.getElementById("summaryTarget"),
    summaryStatus: document.getElementById("summaryStatus"),
    summaryCount: document.getElementById("summaryCount"),
    confirmInput: document.getElementById("confirmInput"),
    assignButton: document.getElementById("assignButton"),
    progressBar: document.getElementById("progressBar"),
    progressText: document.getElementById("progressText"),
    resultText: document.getElementById("resultText"),
    logList: document.getElementById("logList"),
    toast: document.getElementById("toast"),
    connectionTitle: document.querySelector("#connection h3"),
    panels: {
      connection: document.getElementById("connection"),
      source: document.getElementById("source"),
      tickets: document.getElementById("tickets"),
      target: document.getElementById("target"),
      confirm: document.getElementById("confirm")
    },
    stepLinks: Array.prototype.slice.call(document.querySelectorAll("[data-step-link]"))
  };

  function init() {
    state.baseUrl = sessionStorage.getItem("helpdeskBaseUrl") || DEFAULT_BASE_URL;
    state.token = sessionStorage.getItem("helpdeskToken") || "";
    state.loggedInEmail = sessionStorage.getItem("helpdeskEmail") || "";
    
    var cachedUsers = sessionStorage.getItem("helpdeskUsers");
    if (cachedUsers) {
      try {
        state.users = JSON.parse(cachedUsers);
        state.filteredUsers = state.users.slice();
      } catch (e) {
        state.users = [];
      }
    }

    els.baseUrlInput.value = state.baseUrl;
    
    var isAuthenticated = Boolean(state.token && state.users.length > 0);
    setConnected(isAuthenticated);
    setAuthenticated(isAuthenticated);
    
    if (isAuthenticated) {
      renderUsers();
    }

    renderStatusCards();
    bindEvents();
    updateSummary();
    updateSteps();
  }

  function bindEvents() {
    els.connectionForm.addEventListener("submit", function (event) {
      event.preventDefault();
      loadUsers();
    });

    els.logoutButton.addEventListener("click", logout);

    els.userSearchInput.addEventListener("input", function () {
      filterUsers(els.userSearchInput.value);
    });

    els.sourceUserSelect.addEventListener("change", function () {
      state.sourceUserId = els.sourceUserSelect.value;
      state.selectedStatus = "";
      state.tickets = [];
      state.selectedTickets = [];
      els.transferCountInput.value = state.sourceUserId ? "1" : "0";
      resetTicketPreview(state.sourceUserId ? "Loading ticket counts..." : "Choose a source user first.");
      updateSummary();
      updateSteps();

      if (state.sourceUserId) {
        refreshCounts();
      }
    });

    els.targetUserSelect.addEventListener("change", function () {
      state.targetUserId = els.targetUserSelect.value;
      updateSummary();
    });

    els.refreshCountsButton.addEventListener("click", refreshCounts);

    els.previewButton.addEventListener("click", function () {
      if (!state.selectedStatus || state.tickets.length === 0) {
        selectStatus(state.selectedStatus || "ALL");
        return;
      }

      previewSelectedTickets();
    });

    els.transferCountInput.addEventListener("input", function () {
      previewSelectedTickets();
    });

    els.transferCountInput.addEventListener("change", function () {
      var val = parseInt(els.transferCountInput.value, 10);
      if (isNaN(val) || val < 1) {
        val = 1;
      }
      if (val > state.tickets.length) {
        val = state.tickets.length;
      }
      els.transferCountInput.value = String(val);
      previewSelectedTickets();
    });

    els.confirmInput.addEventListener("input", updateAssignButton);

    els.assignButton.addEventListener("click", assignTickets);

    els.stepLinks.forEach(function (link) {
      link.addEventListener("click", function (event) {
        var key = link.dataset.stepLink;
        var panel = els.panels[key];
        
        if (panel.classList.contains("is-locked")) {
          event.preventDefault();
          showToast("Please complete the previous steps first.");
        }
      });
    });
  }

  async function loadUsers() {
    // Always use the hardcoded base URL - do not re-read from the hidden input
    state.baseUrl = DEFAULT_BASE_URL;
    var email = els.emailInput.value.trim();
    var password = els.passwordInput.value;

    if (!email || !password) {
      showToast("Enter your email and password.");
      return;
    }

    setBusy(els.loadUsersButton, true, "Logging in...");

    try {
      state.token = await login(email, password);
      setBusy(els.loadUsersButton, true, "Loading users...");

      var response = await requestJson(buildApiUrl("/assignees"));

      state.users = response.data || [];
      state.filteredUsers = state.users.slice();
      state.loggedInEmail = email;

      sessionStorage.setItem("helpdeskBaseUrl", state.baseUrl);
      sessionStorage.setItem("helpdeskToken", state.token);
      sessionStorage.setItem("helpdeskEmail", state.loggedInEmail);
      sessionStorage.setItem("helpdeskUsers", JSON.stringify(state.users));

      renderUsers();
      setConnected(true);
      setAuthenticated(true);
      showToast("Logged in and loaded users.");
      updateSteps();

      setTimeout(function () {
        var nextPanel = document.getElementById("source");
        if (nextPanel) {
          nextPanel.scrollIntoView({ behavior: "smooth" });
        }
      }, 100);
    } catch (error) {
      state.token = "";
      state.loggedInEmail = "";
      setAuthenticated(false);
      setConnected(false);
      showToast(error.message || "Could not login or load users.");
    } finally {
      els.passwordInput.value = "";
      setBusy(els.loadUsersButton, false, "Login and load users");
    }
  }

  async function refreshCounts() {
    if (!state.sourceUserId) {
      showToast("Choose a source user first.");
      return;
    }

    setBusy(els.refreshCountsButton, true, "Refreshing...");
    state.isLoadingCounts = true;
    state.statusCounts = {};
    renderStatusCards();
    updateSteps();

    try {
      var counts = await Promise.all(
        STATUSES.map(function (status) {
          return getCount(state.sourceUserId, status.name).then(function (count) {
            return { id: status.id, name: status.name, count: count };
          });
        })
      );

      counts.forEach(function (item) {
        state.statusCounts[item.id] = item;
      });

      state.isLoadingCounts = false;
      renderStatusCards();
      showToast("Status counts refreshed.");

      if (getGrandTotal() > 0) {
        await selectStatus("ALL");
      } else {
        resetTicketPreview("No tickets found for this source user.");
      }
    } catch (error) {
      state.isLoadingCounts = false;
      renderStatusCards();
      resetTicketPreview(error.message || "Could not refresh status counts.");
      showToast(error.message || "Could not refresh status counts.");
    } finally {
      state.isLoadingCounts = false;
      setBusy(els.refreshCountsButton, false, "Refresh status counts");
      updateSteps();
    }
  }

  async function fetchTicketsForStatus(statusName) {
    return getAllTickets(state.sourceUserId, statusName);
  }

  async function selectStatus(statusName) {
    if (!state.sourceUserId || state.isAssigning || state.isLoadingCounts || state.isFetchingTickets) {
      return;
    }

    state.selectedStatus = statusName;
    state.tickets = [];
    state.selectedTickets = [];
    state.isFetchingTickets = true;
    renderStatusCards();
    resetTicketPreview("Fetching tickets...");
    updateSteps();

    try {
      var tickets = [];

      if (statusName === "ALL") {
        for (var index = 0; index < STATUSES.length; index += 1) {
          var statusTickets = await fetchTicketsForStatus(STATUSES[index].name);
          tickets = tickets.concat(statusTickets);
        }
      } else {
        tickets = await fetchTicketsForStatus(statusName);
      }

      state.tickets = tickets.filter(function (ticket) {
        return String(ticket[11]) === String(state.sourceUserId);
      });

      els.availableCountLabel.textContent = state.tickets.length + " available";
      els.transferCountInput.max = String(Math.max(state.tickets.length, 1));
      els.transferCountInput.min = state.tickets.length > 0 ? "1" : "0";
      els.transferCountInput.value = state.tickets.length > 0 ? String(Math.min(Math.max(Number(els.transferCountInput.value) || 1, 1), state.tickets.length)) : "0";

      if (state.tickets.length === 0) {
        resetTicketPreview("No tickets found for this source and status.");
      } else {
        previewSelectedTickets();
      }
    } catch (error) {
      resetTicketPreview(error.message || "Could not fetch tickets.");
      showToast(error.message || "Could not fetch tickets.");
    } finally {
      state.isFetchingTickets = false;
      renderStatusCards();
      updateSteps();
    }
  }

  function previewSelectedTickets() {
    if (!state.tickets.length) {
      state.selectedTickets = [];
      resetTicketPreview("No tickets available.");
      updateSummary();
      return;
    }

    var requestedCount = parseInt(els.transferCountInput.value, 10);
    if (isNaN(requestedCount) || requestedCount < 0) {
      requestedCount = 0;
    }

    var clampedCount = Math.min(state.tickets.length, requestedCount);
    state.selectedTickets = state.tickets.slice(0, clampedCount);
    renderTicketTable();
    updateSummary();
    updateSteps();
  }

  async function assignTickets() {
    if (!canAssign()) {
      showToast("Complete the summary and type YES first.");
      return;
    }

    state.isAssigning = true;
    var success = 0;
    var failed = 0;

    els.assignButton.disabled = true;
    els.logList.innerHTML = "";
    updateProgress(0, state.selectedTickets.length, success, failed);

    for (var index = 0; index < state.selectedTickets.length; index += 1) {
      if (!state.isAssigning) {
        appendLog("-", "Process cancelled by user reset", false);
        break;
      }

      var ticket = state.selectedTickets[index];
      var ticketId = ticket[0];

      try {
        await requestJson(buildApiUrl("/assign/" + encodeURIComponent(ticketId)), {
          method: "PUT",
          body: {
            assigned_to: state.targetUserId
          }
        });

        success += 1;
        appendLog(ticketId, "Assigned", true);
      } catch (error) {
        failed += 1;
        appendLog(ticketId, error.message || "Failed", false);
      }

      updateProgress(index + 1, state.selectedTickets.length, success, failed);
      await delay(100);
    }

    state.isAssigning = false;
    updateAssignButton();
    showToast("Reassignment completed.");
  }

  function renderUsers() {
    var sourceValue = state.sourceUserId;
    var targetValue = state.targetUserId;

    renderUserOptions(els.sourceUserSelect, sourceValue, "Choose source user");
    renderUserOptions(els.targetUserSelect, targetValue, "Choose target user");

    els.sourceUserSelect.disabled = state.users.length === 0;
    els.targetUserSelect.disabled = state.users.length === 0;
    els.userSearchInput.disabled = state.users.length === 0;
    els.refreshCountsButton.disabled = !state.sourceUserId;
    els.userCountLabel.textContent = state.users.length + " users";
  }

  function renderUserOptions(select, selectedValue, placeholder) {
    var options = ['<option value="">' + escapeHtml(placeholder) + "</option>"];

    var hasSelected = state.filteredUsers.some(function (user) {
      return String(user.id) === String(selectedValue);
    });

    if (selectedValue && !hasSelected) {
      var selectedUser = state.users.find(function (user) {
        return String(user.id) === String(selectedValue);
      });
      if (selectedUser) {
        options.push(
          '<option value="' + escapeHtml(String(selectedUser.id)) + '" selected>' +
            escapeHtml(String(selectedUser.id) + " - " + selectedUser.full_name) +
            "</option>"
        );
      }
    }

    state.filteredUsers.forEach(function (user) {
      if (String(user.id) === String(selectedValue)) {
        return;
      }
      var id = String(user.id);
      options.push(
        '<option value="' + escapeHtml(id) + '">' +
          escapeHtml(id + " - " + user.full_name) +
          "</option>"
      );
    });

    select.innerHTML = options.join("");
  }

  function filterUsers(query) {
    var needle = query.trim().toLowerCase();

    state.filteredUsers = state.users.filter(function (user) {
      var label = String(user.id) + " " + String(user.full_name || "");
      return label.toLowerCase().indexOf(needle) !== -1;
    });

    renderUsers();
  }

  function renderStatusCards() {
    var isLoading = state.isLoadingCounts || state.isFetchingTickets;
    var grandTotal = getGrandTotal();

    var cards = STATUSES.map(function (status) {
      var item = state.statusCounts[status.id];
      var count = isLoading ? "..." : item ? item.count : "-";
      return statusCard(status.name, count, state.selectedStatus === status.name);
    });

    cards.push(statusCard("ALL", isLoading ? "..." : grandTotal, state.selectedStatus === "ALL"));
    els.statusGrid.innerHTML = cards.join("");

    Array.prototype.slice.call(els.statusGrid.querySelectorAll(".status-card")).forEach(function (button) {
      button.addEventListener("click", function () {
        selectStatus(button.dataset.status);
      });
    });
  }

  function statusCard(name, count, selected) {
    return (
      '<button class="status-card' + (selected ? " is-selected" : "") + '" type="button" data-status="' +
      escapeHtml(name) +
      '">' +
      "<span>" +
      escapeHtml(name) +
      "</span>" +
      "<strong>" +
      escapeHtml(String(count)) +
      "</strong>" +
      "</button>"
    );
  }

  function getGrandTotal() {
    return STATUSES.reduce(function (total, status) {
      var item = state.statusCounts[status.id];
      return total + (item ? item.count : 0);
    }, 0);
  }

  function renderTicketTable() {
    if (!state.selectedTickets.length) {
      resetTicketPreview("No tickets selected.");
      return;
    }

    els.ticketTableBody.innerHTML = state.selectedTickets.slice(0, 25).map(function (ticket) {
      return (
        "<tr>" +
        "<td>" +
        escapeHtml(String(ticket[0] || "-")) +
        "</td>" +
        "<td>" +
        escapeHtml(String(ticket[4] || "-")) +
        "</td>" +
        "<td>" +
        escapeHtml(truncate(String(ticket[2] || "-"), 140)) +
        "</td>" +
        "</tr>"
      );
    }).join("");
  }

  function resetTicketPreview(message) {
    els.ticketTableBody.innerHTML = '<tr><td colspan="3" class="empty-cell">' + escapeHtml(message) + "</td></tr>";
    els.availableCountLabel.textContent = state.tickets.length + " available";
    setTicketControls();
    updateSummary();
  }

  function setTicketControls() {
    var hasSource = Boolean(state.sourceUserId);
    var hasTickets = state.tickets.length > 0;

    els.transferCountInput.disabled = !hasSource || state.isAssigning;
    els.previewButton.disabled = !hasSource || state.isAssigning;
    els.previewButton.textContent = hasTickets ? "Preview tickets" : "Load tickets";
  }

  function updateSummary() {
    els.summarySource.textContent = formatUser(state.sourceUserId);
    els.summaryTarget.textContent = formatUser(state.targetUserId);
    els.summaryStatus.textContent = state.selectedStatus || "-";
    els.summaryCount.textContent = String(state.selectedTickets.length);
    els.refreshCountsButton.disabled = !state.sourceUserId || state.isAssigning;
    updateAssignButton();
  }

  function updateAssignButton() {
    els.assignButton.disabled = !canAssign();
    updateSteps();
  }

  function canAssign() {
    return Boolean(
      !state.isAssigning &&
      state.token &&
      state.sourceUserId &&
      state.targetUserId &&
      state.selectedTickets.length &&
      state.sourceUserId !== state.targetUserId &&
      els.confirmInput.value.trim().toLowerCase() === "yes"
    );
  }

  function updateProgress(done, total, success, failed) {
    var percent = total > 0 ? Math.round((done / total) * 100) : 0;
    els.progressBar.style.width = percent + "%";
    els.progressText.textContent = done + " of " + total + " processed";
    els.resultText.textContent = "Success: " + success + " | Failed: " + failed;
  }

  function appendLog(ticketId, message, ok) {
    var item = document.createElement("li");
    var status = document.createElement("span");
    var detail = document.createElement("span");

    status.className = ok ? "ok" : "failed";
    status.textContent = ok ? "OK" : "FAIL";
    detail.textContent = "Ticket " + ticketId + " - " + message;

    item.appendChild(detail);
    item.appendChild(status);
    els.logList.prepend(item);
  }

  async function login(email, password) {
    var loginUrl = buildLoginUrl();
    console.log("[Helpdesk] Attempting login to:", loginUrl);

    var response = await requestPublicJson(loginUrl, {
      method: "POST",
      body: {
        email: email,
        password: password
      }
    });

    console.log("[Helpdesk] Login response:", JSON.stringify(response));

    var token = findBearerToken(response);

    if (!token) {
      throw new Error("Login succeeded, but no bearer token was found in the response.");
    }

    return token;
  }

  async function getCount(userId, status) {
    var response = await requestJson(buildApiUrl("/list", {
      limit: 10,
      start: 0,
      assigned_to: userId,
      status: status
    }));
    var message = response.message || {};

    return Number(message.total_count) || 0;
  }

  async function getAllTickets(userId, status) {
    var tickets = [];
    var start = 0;
    var limit = 100;

    while (true) {
      var response = await requestJson(buildApiUrl("/list", {
        limit: limit,
        start: start,
        assigned_to: userId,
        status: status
      }));
      var message = response.message || {};
      var rows = Array.isArray(message.values) ? message.values : [];

      if (rows.length === 0) {
        break;
      }

      tickets = tickets.concat(rows);

      if (tickets.length >= Number(message.total_count || 0)) {
        break;
      }

      start += limit;
    }

    return tickets;
  }

  async function requestPublicJson(url, options) {
    var requestOptions = options || {};
    var response;

    try {
      response = await fetch(url, {
        method: requestOptions.method || "GET",
        headers: {
          "Accept": "application/json, text/plain, */*",
          "Content-Type": "application/json"
        },
        body: requestOptions.body ? JSON.stringify(requestOptions.body) : undefined
      });
    } catch (error) {
      throw new Error("Browser could not reach the login API. Check network, SSL certificate, and CORS permissions.");
    }

    return parseResponse(response);
  }

  async function requestJson(url, options) {
    var requestOptions = options || {};
    var response;

    try {
      response = await fetch(url, {
        method: requestOptions.method || "GET",
        headers: getHeaders(),
        body: requestOptions.body ? JSON.stringify(requestOptions.body) : undefined
      });
    } catch (error) {
      throw new Error("Browser could not reach the API. Check network, SSL certificate, and CORS permissions.");
    }

    return parseResponse(response);
  }

  async function parseResponse(response) {
    var raw = await response.text();
    var payload = parseJson(raw);

    if (!response.ok || payload.error || payload.success === false) {
      var errMsg = "";
      if (payload.errors && payload.errors.msg) {
        errMsg = payload.errors.msg;
      } else if (payload.message && typeof payload.message === "string") {
        errMsg = payload.message;
      } else if (payload.error && typeof payload.error === "string") {
        errMsg = payload.error;
      } else {
        errMsg = "Request failed with status " + response.status;
      }
      throw new Error(errMsg);
    }

    return payload;
  }

  function parseJson(raw) {
    if (!raw) {
      return {};
    }

    try {
      return JSON.parse(raw);
    } catch (error) {
      return raw;
    }
  }

  function getHeaders() {
    return {
      "Authorization": "Bearer " + state.token,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };
  }

  function buildApiUrl(path, params) {
    var url = new URL(state.baseUrl + path);

    Object.keys(params || {}).forEach(function (key) {
      url.searchParams.set(key, params[key]);
    });

    return url.toString();
  }

  function buildLoginUrl() {
    return new URL("../user/login", state.baseUrl + "/").toString();
  }

  function findBearerToken(value) {
    var tokenKeys = {
      token: true,
      access_token: true,
      accessToken: true,
      bearer_token: true,
      bearerToken: true,
      auth_token: true,
      authToken: true,
      api_token: true,
      apiToken: true,
      jwt: true
    };
    var fallback = "";

    function visit(node, key) {
      if (!node || fallback) {
        return "";
      }

      if (typeof node === "string") {
        var clean = node.replace(/^Bearer\s+/i, "").trim();

        if (tokenKeys[key] && clean.length > 20) {
          return clean;
        }

        if (!fallback && looksLikeToken(clean)) {
          fallback = clean;
        }

        return "";
      }

      if (Array.isArray(node)) {
        for (var index = 0; index < node.length; index += 1) {
          var arrayResult = visit(node[index], "");

          if (arrayResult) {
            return arrayResult;
          }
        }

        return "";
      }

      if (typeof node === "object") {
        var keys = Object.keys(node);

        for (var itemIndex = 0; itemIndex < keys.length; itemIndex += 1) {
          var itemKey = keys[itemIndex];
          var result = visit(node[itemKey], itemKey);

          if (result) {
            return result;
          }
        }
      }

      return "";
    }

    return visit(value, "") || fallback;
  }

  function looksLikeToken(value) {
    return value.length > 50 && /^[A-Za-z0-9._-]+$/.test(value);
  }

  function setConnected(isConnected) {
    els.connectionState.classList.toggle("is-connected", isConnected);
    els.connectionState.lastChild.textContent = isConnected ? " Connected" : " Not connected";
  }

  function setAuthenticated(isAuthenticated) {
    document.body.classList.toggle("login-only", !isAuthenticated);
    document.body.classList.toggle("is-authenticated", isAuthenticated);
    els.connectionTitle.textContent = isAuthenticated ? "Connected" : "Login first";

    var emailEl = document.getElementById("loggedInUserEmail");
    var avatarEl = document.getElementById("connectionAvatar");

    if (emailEl) {
      emailEl.textContent = state.loggedInEmail || "Logged in";
    }
    if (avatarEl && state.loggedInEmail) {
      avatarEl.textContent = state.loggedInEmail.charAt(0).toUpperCase();
    }
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    button.textContent = label;
  }

  function updateSteps() {
    var isTargetValid = Boolean(state.targetUserId && state.sourceUserId !== state.targetUserId);
    var done = {
      connection: state.users.length > 0,
      source: Boolean(state.sourceUserId && Object.keys(state.statusCounts).length),
      tickets: state.selectedTickets.length > 0,
      target: isTargetValid,
      confirm: canAssign()
    };
    var activeKey = activeStepKey(done);

    els.stepLinks.forEach(function (link) {
      var key = link.dataset.stepLink;
      var panel = els.panels[key];
      var isLocked = !done[key] && key !== activeKey;

      link.classList.toggle("is-done", Boolean(done[key]));
      link.classList.toggle("is-active", key === activeKey);
    });

    Object.keys(els.panels).forEach(function (key) {
      var panel = els.panels[key];
      var isLocked = !done[key] && key !== activeKey;

      panel.classList.toggle("is-complete", Boolean(done[key]));
      panel.classList.toggle("is-current", key === activeKey);
      panel.classList.toggle("is-locked", isLocked);
    });

    var isAuthenticated = Boolean(state.token && state.users.length > 0);

    // 1. Connection Panel
    els.baseUrlInput.disabled = isAuthenticated || state.isAssigning;
    els.emailInput.disabled = isAuthenticated || state.isAssigning;
    els.passwordInput.disabled = isAuthenticated || state.isAssigning;
    els.loadUsersButton.disabled = isAuthenticated || state.isAssigning;
    els.logoutButton.disabled = !isAuthenticated || state.isAssigning;

    // 2. Source Panel
    var sourceLocked = !done.connection;
    els.userSearchInput.disabled = sourceLocked || state.isAssigning;
    els.sourceUserSelect.disabled = sourceLocked || state.isAssigning;
    els.refreshCountsButton.disabled = sourceLocked || !state.sourceUserId || state.isAssigning || state.isLoadingCounts;

    // 3. Tickets Panel
    var ticketsLocked = !done.source;
    Array.prototype.slice.call(els.statusGrid.querySelectorAll(".status-card")).forEach(function (button) {
      button.disabled = ticketsLocked || state.isAssigning || state.isLoadingCounts || state.isFetchingTickets;
    });
    els.transferCountInput.disabled = ticketsLocked || state.isAssigning || state.tickets.length === 0;
    els.previewButton.disabled = ticketsLocked || state.isAssigning || state.tickets.length === 0;

    // 4. Target Panel
    var targetLocked = !done.tickets;
    els.targetUserSelect.disabled = targetLocked || state.isAssigning;

    var targetErrorEl = document.getElementById("targetError");
    if (targetErrorEl) {
      if (state.sourceUserId && state.targetUserId && state.sourceUserId === state.targetUserId) {
        targetErrorEl.style.display = "block";
      } else {
        targetErrorEl.style.display = "none";
      }
    }

    // 5. Confirm Panel
    var confirmLocked = !done.target;
    els.confirmInput.disabled = confirmLocked || state.isAssigning;
    els.assignButton.disabled = !canAssign();
  }

  function activeStepKey(done) {
    if (!done.connection) return "connection";
    if (!done.source) return "source";
    if (!done.tickets) return "tickets";
    if (!done.target) return "target";
    return "confirm";
  }

  function logout() {
    state.isAssigning = false;

    state.token = "";
    state.users = [];
    state.filteredUsers = [];
    state.sourceUserId = "";
    state.targetUserId = "";
    state.statusCounts = {};
    state.selectedStatus = "";
    state.tickets = [];
    state.selectedTickets = [];
    state.loggedInEmail = "";
    state.isLoadingCounts = false;
    state.isFetchingTickets = false;

    sessionStorage.removeItem("helpdeskToken");
    sessionStorage.removeItem("helpdeskUsers");
    sessionStorage.removeItem("helpdeskEmail");

    els.passwordInput.value = "";
    els.userSearchInput.value = "";
    els.confirmInput.value = "";
    els.progressBar.style.width = "0";
    els.progressText.textContent = "Waiting to start";
    els.resultText.textContent = "Success: 0 | Failed: 0";
    els.logList.innerHTML = "";

    renderUsers();
    renderStatusCards();
    resetTicketPreview("Choose a source user and status to preview tickets.");
    setAuthenticated(false);
    setConnected(false);
    updateSummary();
    updateSteps();
  }

  function normalizeBaseUrl(value) {
    return String(value || "").trim().replace(/\/+$/, "");
  }

  function formatUser(userId) {
    if (!userId) return "-";

    var user = state.users.find(function (item) {
      return String(item.id) === String(userId);
    });

    return user ? user.full_name + " (" + user.id + ")" : "Unknown (" + userId + ")";
  }

  function truncate(value, maxLength) {
    return value.length > maxLength ? value.slice(0, maxLength - 1) + "..." : value;
  }

  function delay(ms) {
    return new Promise(function (resolve) {
      window.setTimeout(resolve, ms);
    });
  }

  function escapeHtml(value) {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  var toastTimer;

  function showToast(message) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove("is-visible");
    }, 4200);
  }

  init();
}());
