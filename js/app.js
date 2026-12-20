// =====================================================
// 지갑지킴이 2.1.1
// =====================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/12.2.1/firebase-app.js";

import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  orderBy,
  where,
  limit,
  documentId,
  onSnapshot,
  serverTimestamp,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-firestore.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.2.1/firebase-auth.js";

// =====================================================
// 앱 실행 환경 감지 + 브라우저 앱 모드 미리보기
// =====================================================

const params =
    new URLSearchParams(window.location.search);

const isAppPreview =
    params.get("app") === "1";

const isNativeApp =
  Boolean(
    window.Capacitor?.isNativePlatform?.()
  );


const nativeBiometric =
  isNativeApp
    ? window.Capacitor?.Plugins?.NativeBiometric ||
      (
        typeof window.Capacitor?.registerPlugin === "function"
          ? window.Capacitor.registerPlugin(
            "NativeBiometric"
          )
          : null
      )
    : null;


const nativeApp =
  isNativeApp
    ? window.Capacitor?.Plugins?.App ||
      (
        typeof window.Capacitor?.registerPlugin === "function"
          ? window.Capacitor.registerPlugin("App")
          : null
      )
    : null;


const APP_HISTORY_STATE_KEY =
  "wallet-keeper-view";


const APP_LOCK_KEY =
  "wallet-keeper-app-lock-v1";


// 새 지출을 연달아 적을 때만 마지막으로 입력한 날짜를 잠깐 기억합니다.
const RECENT_EXPENSE_DATE_TTL_MS =
  5 * 60 * 1000;


let appLockData =
  null;


let appLockResolver =
  null;


let appLockMode =
  "unlock";


let pendingAppLockPin =
  "";


let appShouldLockOnResume =
  false;

if (isNativeApp || isAppPreview) {
    document.body.classList.add("app-mode");
}
// =====================================================
// Firebase
// =====================================================

const firebaseConfig = {
  apiKey: "AIzaSyDiHLEi_GAgfHax_3XwYd6z9xO433kSEDY",
  authDomain: "wallet-budget-8cadd.firebaseapp.com",
  projectId: "wallet-budget-8cadd",
  storageBucket: "wallet-budget-8cadd.firebasestorage.app",
  messagingSenderId: "924575676755",
  appId: "1:924575676755:web:f4d118ee533c7f45fd89a6"
};


const app =
  initializeApp(
    firebaseConfig
  );


const db =
  getFirestore(
    app
  );


const auth =
  getAuth(
    app
  );


// =====================================================
// 기본 카테고리
// =====================================================

const defaultCategories = [
  { name: "식비", emoji: "🍚" },
  { name: "간식", emoji: "🍪" },
  { name: "데이트", emoji: "💕" },
  { name: "생필품", displayName: "일상", emoji: "🏠" },
  { name: "FLEX", displayName: "플렉스", emoji: "💸" },
  { name: "쇼핑", emoji: "🛍️" },
  { name: "미용", emoji: "💇" },
  { name: "교통", emoji: "🚇" },
  { name: "play", displayName: "여가", emoji: "🎉" },
  { name: "의료", emoji: "🩺" }
].map(category => ({ ...category, isDefault: true }));

// 기존 저장 키와 추가 카테고리는 보존하고 첫 적용 때만 기본 순서로 정렬한다.
function initialCategoryOrder(saved) {
  const remaining = normalizeNecessitiesCategories(saved);
  const ordered = defaultCategories.map(base => {
    const label = categoryLabel(base);
    let index = remaining.findIndex(item => categoryLabel(item) === label);
    if (index < 0) {
      index = remaining.findIndex(item => item.name.toLowerCase() === base.name.toLowerCase());
    }
    if (index < 0) return base;
    const [item] = remaining.splice(index, 1);
    return { ...item, displayName: label, isDefault: true };
  });
  return ordered.concat(remaining);
}



// =====================================================
// 앱 상태
// =====================================================

let currentUser =
  null;


let myProfile =
  null;


let partnerProfile =
  null;


let currentCouple =
  null;


let coupleId =
  null;


let expenses =
  [];


let privateDetails =
  {};


let categories =
  [...defaultCategories];


let necessitiesCategoryMigrationInProgress =
  false;


let monthlySettings = {

  sharedBudget: 0,

  groupBudgets: {},

  personalGroupBudgets: {},

  personalBudgets: {}

};


const today =
  new Date();


let selectedYear =
  today.getFullYear();


let selectedMonth =
  today.getMonth() + 1;


let monthPickerSelectedYear =
  selectedYear;


let editingExpenseId =
  null;


let editingLegacyAnnualExpenseId =
  null;


let editingAnnualEntryId =
  null;


let detailUserUid =
  null;


let annualEntries =
  [];


let annualSettings = {

  startAsset: 0,

  assets: [],

  annualBudgets: {}

};


let selectedAnnualYear =
  today.getFullYear();


let assetDraft =
  null;


let budgetModalMode =
  "shared";


// 최근 거래는 처음 15개만 표시

let transactionVisibleCount =
  15;


let selectedProfileIcon =
  "🩷";


let selectedSettingsIcon =
  "🩷";


// =====================================================
// Firestore 실시간 구독
// =====================================================

let unsubscribeExpenses =
  null;


let unsubscribeMonthlySettings =
  null;


let unsubscribeCategories =
  null;


let unsubscribeCouple =
  null;


let unsubscribePartnerProfile =
  null;


let unsubscribePrivateDetails =
  null;


let unsubscribeAnnualEntries =
  null;


let unsubscribeAnnualSettings =
  null;


// =====================================================
// DOM
// =====================================================

const $ =
  (id) =>
    document.getElementById(
      id
    );


// =====================================================
// 화면
// =====================================================

const loginScreen =
  $("login-screen");


const appStartupScreen =
  $("app-startup-screen");


const signupScreen =
  $("signup-screen");


const passwordResetScreen =
  $("password-reset-screen");


const profileScreen =
  $("profile-screen");


const coupleSetupScreen =
  $("couple-setup-screen");


const inviteScreen =
  $("invite-screen");


const joinCoupleScreen =
  $("join-couple-screen");


const appScreen =
  $("app-screen");


const personDetailScreen =
  $("person-detail-screen");


const annualScreen =
  $("annual-screen");


const weddingScreen =
  $("wedding-screen");


const allScreens = [

  loginScreen,
  signupScreen,
  passwordResetScreen,
  profileScreen,
  coupleSetupScreen,
  inviteScreen,
  joinCoupleScreen,
  appScreen,
  annualScreen,
  weddingScreen,
  personDetailScreen

].filter(
  Boolean
);


// =====================================================
// 로그인 / 회원가입
// =====================================================

const loginEmail =
  $("login-email");


const loginPassword =
  $("login-password");


const loginBtn =
  $("login-btn");


const loginError =
  $("login-error");


const showSignupBtn =
  $("show-signup-btn");


const showPasswordResetBtn =
  $("show-password-reset-btn");


const passwordResetBackBtn =
  $("password-reset-back-btn");


const passwordResetEmail =
  $("password-reset-email");


const sendPasswordResetBtn =
  $("send-password-reset-btn");


const passwordResetMessage =
  $("password-reset-message");


const signupBackBtn =
  $("signup-back-btn");


const signupEmail =
  $("signup-email");


const signupPassword =
  $("signup-password");


const signupPasswordConfirm =
  $("signup-password-confirm");


const signupBtn =
  $("signup-btn");


const signupError =
  $("signup-error");


// =====================================================
// 프로필
// =====================================================

const profileNickname =
  $("profile-nickname");


const profileIconButtons =
  document.querySelectorAll(
    ".profile-icon-btn"
  );


const customProfileIcon =
  $("custom-profile-icon");


const saveProfileBtn =
  $("save-profile-btn");


const profileError =
  $("profile-error");


// =====================================================
// 커플 연결
// =====================================================

const setupMyIcon =
  $("setup-my-icon");


const setupMyNickname =
  $("setup-my-nickname");


const createCoupleBtn =
  $("create-couple-btn");


const showJoinCoupleBtn =
  $("show-join-couple-btn");


const setupLogoutBtn =
  $("setup-logout-btn");


const inviteCodeElement =
  $("invite-code");


const copyInviteCodeBtn =
  $("copy-invite-code-btn");


const inviteContinueBtn =
  $("invite-continue-btn");


const joinBackBtn =
  $("join-back-btn");


const joinCodeInput =
  $("join-code-input");


const joinCoupleBtn =
  $("join-couple-btn");


const joinError =
  $("join-error");


// =====================================================
// 헤더 / 월 이동
// =====================================================

const settingsBtn =
  $("settings-btn");


const logoutBtn =
  $("logout-btn");


const prevMonthBtn =
  $("prev-month-btn");


const nextMonthBtn =
  $("next-month-btn");


const currentMonthTitle =
  $("current-month-title");


const monthPicker =
  $("month-picker");


const monthPickerYearSelect =
  $("month-picker-year-select");


const monthPickerMonthSelect =
  $("month-picker-month-select");


const monthPickerApplyBtn =
  $("month-picker-apply-btn");


// =====================================================
// 공동 대시보드
// =====================================================

const sharedUsedAmount =
  $("shared-used-amount");


const sharedBudgetAmount =
  $("shared-budget-amount");


const sharedBudgetPercent =
  $("shared-budget-percent");


const sharedBudgetProgress =
  $("shared-budget-progress");


const sharedRemainingAmount =
  $("shared-remaining-amount");


const budgetSettingBtn =
  $("budget-setting-btn");


const monthlyGroupList =
  $("monthly-group-list");


const monthlyGroupBudgetBtn =
  $("monthly-group-budget-btn");


// 화면에서는 각자 생활비 다음에 개인 지출현황을 보여줍니다.
const personalOverviewSection =
  document.querySelector(
    ".personal-overview-section"
  );


const monthlyGroupsSection =
  document.querySelector(
    ".monthly-groups-section"
  );


const themeHelpModal =
  $("theme-help-modal");


const themeHelpIcon =
  $("theme-help-icon");


const themeHelpTitle =
  $("theme-help-title");


const themeHelpText =
  $("theme-help-text");


const closeThemeHelpModalBtn =
  $("close-theme-help-modal-btn");


// =====================================================
// 월 진행률
// =====================================================

const monthProgressPercent =
  $("month-progress-percent");


const monthProgressBar =
  $("month-progress-bar");


const monthBudgetStatus =
  $("month-budget-status");


// =====================================================
// 내 생활비
// =====================================================

const myIcon =
  $("my-icon");


const myNickname =
  $("my-nickname");


const myUsedAmount =
  $("my-used-amount");


const myBudgetAmount =
  $("my-budget-amount");


const myBudgetPercent =
  $("my-budget-percent");


const myBudgetProgress =
  $("my-budget-progress");


const myRemainingAmount =
  $("my-remaining-amount");


const myDetailBtn =
  $("my-detail-btn");


// =====================================================
// 상대 생활비
// =====================================================

const partnerIcon =
  $("partner-icon");


const partnerNickname =
  $("partner-nickname");


const partnerUsedAmount =
  $("partner-used-amount");


const partnerBudgetAmount =
  $("partner-budget-amount");


const partnerBudgetPercent =
  $("partner-budget-percent");


const partnerBudgetProgress =
  $("partner-budget-progress");


const partnerRemainingAmount =
  $("partner-remaining-amount");


const partnerDetailBtn =
  $("partner-detail-btn");


// =====================================================
// 카테고리
// =====================================================

const categorySettingBtn =
  $("category-setting-btn");


const sharedCategoryList =
  $("shared-category-list");


// =====================================================
// 지출 / 거래내역
// =====================================================

const addExpenseBtn =
  $("add-expense-btn");


const monthlyIncomeAddBtn =
  $("monthly-income-add-btn");


const monthlyIncomeHistoryBtn =
  $("monthly-income-history-btn");


const monthlyIncomeHistoryModal =
  $("monthly-income-history-modal");


const closeMonthlyIncomeHistoryBtn =
  $("close-monthly-income-history-btn");


const monthlyIncomeList =
  $("monthly-income-list");


const monthlyIncomePeriod =
  $("monthly-income-period");


const monthlyIncomeTotal =
  $("monthly-income-total");


const transactionList =
  $("transaction-list");


const transactionSort =
  $("transaction-sort");


const transactionMoreBtn =
  $("transaction-more-btn");


// =====================================================
// 소비 달력
// =====================================================

const expenseCalendar =
  $("expense-calendar");


// =====================================================
// 맨 위로 버튼
// =====================================================

const scrollTopBtn =
  $("scroll-top-btn");


// =====================================================
// 개인 상세
// =====================================================

const detailBackBtn =
  $("detail-back-btn");


const detailPersonIcon =
  $("detail-person-icon");


const detailMonthLabel =
  $("detail-month-label");


const detailPersonName =
  $("detail-person-name");


const detailUsedAmount =
  $("detail-used-amount");


const detailBudgetAmount =
  $("detail-budget-amount");


const detailBudgetPercent =
  $("detail-budget-percent");


const detailBudgetProgress =
  $("detail-budget-progress");


const detailRemainingAmount =
  $("detail-remaining-amount");


const detailCategoryList =
  $("detail-category-list");


const detailAloneAmount =
  $("detail-alone-amount");


const detailAlonePercent =
  $("detail-alone-percent");


const detailTogetherAmount =
  $("detail-together-amount");


const detailTogetherPercent =
  $("detail-together-percent");


const detailTransactionList =
  $("detail-transaction-list");


// =====================================================
// 지출 모달
// =====================================================

const expenseModal =
  $("expense-modal");


const expenseModalTitle =
  $("expense-modal-title");


const closeModalBtn =
  $("close-modal");


const dateInput =
  $("expense-date");


const amountInput =
  $("expense-amount");


const typeButtons =
  document.querySelectorAll(
    ".type-btn"
  );


const categoryInput =
  $("expense-category");


const expenseGroupInput =
  $("expense-group");


const descriptionInput =
  $("expense-description");


const expenseCategoryGroup =
  $("expense-category-group");


const expenseDescriptionLabel =
  $("expense-description-label");


const privateExpenseGroup =
  $("private-expense-group");


const privateExpenseToggle =
  $("private-expense-toggle");


const payerButtons =
  document.querySelectorAll(
    ".payer-btn"
  );


const payerMeIcon =
  $("payer-me-icon");


const payerMeName =
  $("payer-me-name");


const payerPartnerIcon =
  $("payer-partner-icon");


const payerPartnerName =
  $("payer-partner-name");


const saveExpenseBtn =
  $("save-expense");


const groupExpenseDetailModal =
  $("group-expense-detail-modal");

const closeGroupExpenseDetailModalBtn =
  $("close-group-expense-detail-modal-btn");

const groupExpenseDetailTitle =
  $("group-expense-detail-title");

const groupExpenseDetailPeriod =
  $("group-expense-detail-period");

const groupExpenseDetailTotal =
  $("group-expense-detail-total");


const confirmationModal =
  $("confirmation-modal");


const confirmationTitle =
  $("confirmation-title");


const confirmationIcon =
  $("confirmation-icon");


const confirmationMessage =
  $("confirmation-message");


const confirmationCancelBtn =
  $("confirmation-cancel-btn");


const confirmationConfirmBtn =
  $("confirmation-confirm-btn");


let confirmationResolver =
  null;

const groupExpenseDetailList =
  $("group-expense-detail-list");

let openedExpenseGroupDetail =
  null;


// =====================================================
// 예산 모달
// =====================================================

const budgetModal =
  $("budget-modal");


const budgetModalTitle =
  $("budget-modal-title");


const budgetModalDescription =
  $("budget-modal-description");


const sharedBudgetSettingSection =
  $("shared-budget-setting-section");


const groupBudgetSettingSection =
  $("group-budget-setting-section");


const groupBudgetOwnerCopy =
  $("group-budget-owner-copy");


const personalBudgetSettingSection =
  $("personal-budget-setting-section");


const closeBudgetModal =
  $("close-budget-modal");


const sharedBudgetInput =
  $("shared-budget-input");


const myBudgetInput =
  $("my-budget-input");


const partnerBudgetInput =
  $("partner-budget-input");


const fixedBudgetInput =
  $("fixed-budget-input");


const preparedBudgetInput =
  $("prepared-budget-input");


const specialBudgetInput =
  $("special-budget-input");


const budgetMyIcon =
  $("budget-my-icon");


const budgetMyName =
  $("budget-my-name");


const budgetPartnerIcon =
  $("budget-partner-icon");


const budgetPartnerName =
  $("budget-partner-name");


const saveBudgetBtn =
  $("save-budget-btn");


const personalBudgetSettingBtn =
  $("personal-budget-setting-btn");


// =====================================================
// 카테고리 모달
// =====================================================

const categoryModal =
  $("category-modal");


const closeCategoryModal =
  $("close-category-modal");


const categorySettingList =
  $("category-setting-list");


const newCategoryEmoji =
  $("new-category-emoji");


const newCategoryName =
  $("new-category-name");


const addCategoryBtn =
  $("add-category-btn");


// =====================================================
// 설정 모달
// =====================================================

const settingsModal =
  $("settings-modal");


const closeSettingsModal =
  $("close-settings-modal");


const settingsNickname =
  $("settings-nickname");


const settingsIconButtons =
  document.querySelectorAll(
    ".settings-icon-btn"
  );


const customSettingsIcon =
  $("custom-settings-icon");


const saveSettingsProfileBtn =
  $("save-settings-profile-btn");


const settingsInviteCode =
  $("settings-invite-code");


const settingsPartnerName =
  $("settings-partner-name");


const appLockSettingsSection =
  $("app-lock-settings-section");


const appLockStatus =
  $("app-lock-status");


const appLockSettingsBtn =
  $("app-lock-settings-btn");


const appLockModal =
  $("app-lock-modal");


const appLockTitle =
  $("app-lock-title");


const appLockDescription =
  $("app-lock-description");


const appLockForm =
  $("app-lock-form");


const appLockPinInput =
  $("app-lock-pin-input");


const appLockMessage =
  $("app-lock-message");


const appLockSubmitBtn =
  $("app-lock-submit-btn");


const appLockBiometricBtn =
  $("app-lock-biometric-btn");


// =====================================================
// 개인 연간 자산
// =====================================================

function isWeddingRecord(record) {
  return record?.recordKind === "wedding-expense" ||
    record?.recordKind === "wedding-deposit" ||
    record?.expenseGroup === "wedding";
}


function getWeddingExpenses() {
  return expenses.filter((record) =>
    record.recordKind === "wedding-expense" ||
    (
      !record.recordKind &&
      record.expenseGroup === "wedding"
    )
  );
}


function getWeddingDeposits() {
  return expenses.filter((record) => record.recordKind === "wedding-deposit");
}


function getWeddingPayerName(uid) {
  return getProfileByUid(uid)?.nickname || "기록한 사람";
}


function getWeddingDepositUids(record) {
  const savedUids =
    Array.isArray(record?.depositorUids)
      ? record.depositorUids.filter(Boolean)
      : [];

  return savedUids.length
    ? savedUids
    : (record?.payerUid ? [record.payerUid] : []);
}


function getWeddingDepositTotal(record) {
  return Number(record?.amount || 0) * getWeddingDepositUids(record).length;
}


function renderWeddingDepositorOptions(selectedUids = []) {
  if (!weddingDepositorOptions) return;

  const chosen = new Set(
    selectedUids.length
      ? selectedUids
      : [currentUser?.uid].filter(Boolean)
  );

  weddingDepositorOptions.innerHTML =
    [myProfile, partnerProfile]
      .filter(Boolean)
      .map((profile) => `
        <label class="wedding-depositor-option">
          <input type="checkbox" value="${escapeHtml(profile.uid)}" ${chosen.has(profile.uid) ? "checked" : ""}>
          <span>${escapeHtml(profile.icon || "💜")}</span>
          <b>${escapeHtml(profile.nickname || "사용자")}</b>
        </label>
      `).join("");
}


function getWeddingAllocationLabel(allocation) {
  return ({ together: "🩷 같이", bride: "👰 신부", groom: "🤵 신랑" })[allocation] || "🩷 같이";
}


function renderWeddingRecordList(container, records, mode) {
  if (!container) return;

  const sorted = sortExpenseList(records, "date-desc");
  if (!sorted.length) {
    container.innerHTML = `<div class="empty-message">등록된 ${mode === "deposit" ? "입금" : "지출"} 내역이 없어요.</div>`;
    return;
  }

  container.innerHTML = sorted.map((record) => {
    const depositUids =
      mode === "deposit"
        ? getWeddingDepositUids(record)
        : [];
    const depositPeople =
      depositUids.map((uid) => getProfileByUid(uid)).filter(Boolean);
    const title = mode === "deposit"
      ? (record.description || "결혼 예산 입금")
      : (getPublicDescription(record) || record.description || record.category || "항목 미입력");
    const baseMeta = mode === "deposit"
      ? `${record.date || ""} · 각 ${formatWon(record.amount)} 입금`
      : `${record.date || ""} · ${record.category || "항목 미입력"} · 결제자 ${getWeddingPayerName(record.payerUid)} · ${getWeddingAllocationLabel(record.allocation)}`;
    const meta = record.memo
      ? `${baseMeta} · 메모: ${record.memo}`
      : baseMeta;

    const depositPeopleHtml =
      mode === "deposit"
        ? `<span class="wedding-depositor-chips">${depositPeople.map((profile) => `<span class="wedding-depositor-chip">${escapeHtml(profile.icon || "💜")} ${escapeHtml(profile.nickname || "사용자")}</span>`).join("")}</span>`
        : "";

    const displayAmount =
      mode === "deposit"
        ? getWeddingDepositTotal(record)
        : Number(record.amount || 0);

    return `
      <article class="transaction-item wedding-record-item">
        <div class="transaction-info">
          <h3>${escapeHtml(title)}</h3>
          <p class="transaction-meta">${escapeHtml(meta)}${depositPeopleHtml}</p>
        </div>
        <div class="transaction-right">
          <strong class="transaction-amount ${mode === "deposit" ? "is-positive" : ""}">${mode === "deposit" ? "+" : "−"}${formatWon(displayAmount)}</strong>
          <div class="transaction-actions">
            <button class="edit-wedding-record-btn" type="button" data-id="${escapeHtml(record.id)}">수정</button>
            <button class="delete-wedding-record-btn" type="button" data-id="${escapeHtml(record.id)}">삭제</button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}


function renderWeddingChart(expensesOnly) {
  if (!weddingChartList) return;

  const labels = weddingChartMode === "category"
    ? expensesOnly.reduce((map, record) => {
        const key = record.category || "미분류";
        map[key] = (map[key] || 0) + Number(record.amount || 0);
        return map;
      }, {})
    : expensesOnly.reduce((map, record) => {
        const key = record.allocation || "together";
        map[key] = (map[key] || 0) + Number(record.amount || 0);
        return map;
      }, {});

  const total = expensesOnly.reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const rows = Object.entries(labels).sort(([, a], [, b]) => b - a);

  weddingChartList.innerHTML = rows.length
    ? rows.map(([key, amount]) => {
        const percent = total ? Math.round((amount / total) * 100) : 0;
        const label = weddingChartMode === "category" ? key : getWeddingAllocationLabel(key);
        return `<div class="wedding-chart-row"><div><strong>${escapeHtml(label)}</strong><span>${formatWon(amount)} · ${percent}%</span></div><div class="progress-track"><div class="progress-bar" style="width:${percent}%"></div></div></div>`;
      }).join("")
    : `<div class="empty-message">아직 결혼 지출이 없어요.</div>`;
}


function renderWeddingScreen() {
  if (!weddingScreen) return;

  const weddingExpenses = getWeddingExpenses();
  const deposits = getWeddingDeposits();
  const totalExpense = weddingExpenses.reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const totalDeposit = deposits.reduce(
    (sum, record) => sum + getWeddingDepositTotal(record),
    0
  );

  weddingTotalExpense.textContent = formatWon(totalExpense);
  weddingRemainingBudget.textContent = formatWon(totalDeposit - totalExpense);
  weddingDepositTotal.textContent = `입금 합계 ${formatWon(totalDeposit)}`;

  renderWeddingChart(weddingExpenses);
  renderWeddingRecordList(weddingDepositList, deposits, "deposit");
  renderWeddingRecordList(weddingExpenseList, weddingExpenses, "expense");
}


function renderWeddingPayerOptions(selectedUid) {
  if (!weddingRecordPayer) return;
  const profiles = [myProfile, partnerProfile].filter(Boolean);
  weddingRecordPayer.innerHTML = profiles.map((profile) =>
    `<option value="${escapeHtml(profile.uid)}">${escapeHtml(profile.icon || "💜")} ${escapeHtml(profile.nickname || "사용자")}</option>`
  ).join("");
  weddingRecordPayer.value = selectedUid || currentUser?.uid || "";
}


function setWeddingAllocation(allocation = "together") {
  weddingAllocationButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.weddingAllocation === allocation);
  });
}


function openWeddingRecordModal(mode, record = null) {
  weddingRecordMode = mode;
  editingWeddingRecordId = record?.id || null;
  const isDeposit = mode === "deposit";

  weddingRecordModalTitle.textContent = `${isDeposit ? "입금" : "지출"} ${record ? "수정" : "추가"}`;
  weddingRecordModalDescription.textContent = isDeposit
    ? "결혼 예산으로 넣은 금액을 기록해요."
    : "결혼 준비에 쓴 비용을 기록해요.";
  weddingCategoryGroup.hidden = isDeposit;
  weddingAllocationGroup.hidden = isDeposit;
  weddingPayerGroup.hidden = isDeposit;
  weddingDepositorGroup.hidden = !isDeposit;
  weddingRecordDescriptionLabel.textContent = "내용";
  weddingRecordDate.value = record?.date || getDefaultDate();
  weddingRecordAmount.value = record ? formatMoneyInput(record.amount) : "";
  weddingRecordCategory.value = record?.category || "";
  weddingRecordDescription.value = record?.description || "";
  weddingRecordMemo.value = record?.memo || "";
  renderWeddingPayerOptions(record?.payerUid);
  renderWeddingDepositorOptions(
    isDeposit && record
      ? getWeddingDepositUids(record)
      : []
  );
  setWeddingAllocation(record?.allocation || "together");
  saveWeddingRecordBtn.textContent = record ? "수정하기" : "저장하기";
  weddingRecordModal.classList.add("show");
  initializeEntryInputFlow();
  requestAnimationFrame(() => weddingRecordDate.focus());
}


function openWeddingScreen() {
  renderWeddingScreen();
  showScreen(weddingScreen);
}

const annualBtn =
  $("annual-btn");


const annualBackBtn =
  $("annual-back-btn");


const annualSettingsBtn =
  $("annual-settings-btn");


const annualLogoutBtn =
  $("annual-logout-btn");


const annualYearTitle =
  $("annual-year-title");


const prevAnnualYearBtn =
  $("prev-annual-year-btn");


const nextAnnualYearBtn =
  $("next-annual-year-btn");


const annualCurrentAsset =
  $("annual-current-asset");


const annualIncomeTotal =
  $("annual-income-total");


const annualExpenseTotal =
  $("annual-expense-total");


const annualSpendingGrid =
  $("annual-spending-grid");


const annualGoalSettingBtn =
  $("annual-goal-setting-btn");


const annualGoalModal =
  $("annual-goal-modal");


const closeAnnualGoalModalBtn =
  $("close-annual-goal-modal-btn");


const annualLivingBudgetInput =
  $("annual-living-budget-input");


const annualFixedBudgetInput =
  $("annual-fixed-budget-input");


const annualPreparedBudgetInput =
  $("annual-prepared-budget-input");


const annualSpecialBudgetInput =
  $("annual-special-budget-input");


const saveAnnualGoalsBtn =
  $("save-annual-goals-btn");


const annualMonthlyStatsToggle =
  $("annual-monthly-stats-toggle");


const annualMonthlyStatsContent =
  $("annual-monthly-stats-content");


const annualTagStatsToggle =
  $("annual-tag-stats-toggle");


const annualTagStatsContent =
  $("annual-tag-stats-content");


const annualStartAssetInput =
  $("annual-start-asset-input");


const saveAnnualStartAssetBtn =
  $("save-annual-start-asset-btn");


const assetDetailBtn =
  $("asset-detail-btn");


const assetDetailModal =
  $("asset-detail-modal");


const closeAssetDetailModalBtn =
  $("close-asset-detail-modal-btn");


const assetDetailList =
  $("asset-detail-list");


const assetNameInput =
  $("asset-name-input");


const assetAmountInput =
  $("asset-amount-input");


const addAssetBtn =
  $("add-asset-btn");


const saveAssetsBtn =
  $("save-assets-btn");


const monthlyViewBtn =
  $("monthly-view-btn");


const annualMonthlyViewBtn =
  $("annual-monthly-view-btn");


const annualEntryList =
  $("annual-entry-list");


// =====================================================
// 결혼 준비 화면
// =====================================================

const weddingBtn = $("wedding-btn");
const annualWeddingViewBtn = $("annual-wedding-view-btn");
const weddingMonthlyViewBtn = $("wedding-monthly-view-btn");
const weddingAnnualViewBtn = $("wedding-annual-view-btn");
const weddingSettingsBtn = $("wedding-settings-btn");
const weddingLogoutBtn = $("wedding-logout-btn");
const appBottomNavButtons = document.querySelectorAll(".app-bottom-nav-btn");
const appSettingsLogoutBtn = $("app-settings-logout-btn");
const weddingTotalExpense = $("wedding-total-expense");
const weddingRemainingBudget = $("wedding-remaining-budget");
const weddingDepositTotal = $("wedding-deposit-total");
const weddingChartList = $("wedding-chart-list");
const weddingDepositList = $("wedding-deposit-list");
const weddingExpenseList = $("wedding-expense-list");
const weddingAddExpenseBtn = $("wedding-add-expense-btn");
const weddingAddDepositBtn = $("wedding-add-deposit-btn");
const weddingRecordModal = $("wedding-record-modal");
const closeWeddingRecordModalBtn = $("close-wedding-record-modal-btn");
const weddingRecordModalTitle = $("wedding-record-modal-title");
const weddingRecordModalDescription = $("wedding-record-modal-description");
const weddingRecordDate = $("wedding-record-date");
const weddingRecordAmount = $("wedding-record-amount");
const weddingRecordCategory = $("wedding-record-category");
const weddingRecordDescription = $("wedding-record-description");
const weddingRecordDescriptionLabel = $("wedding-record-description-label");
const weddingRecordMemo = $("wedding-record-memo");
const weddingRecordPayer = $("wedding-record-payer");
const weddingPayerGroup = $("wedding-payer-group");
const weddingDepositorGroup = $("wedding-depositor-group");
const weddingDepositorOptions = $("wedding-depositor-options");
const weddingCategoryGroup = $("wedding-category-group");
const weddingAllocationGroup = $("wedding-allocation-group");
const saveWeddingRecordBtn = $("save-wedding-record-btn");
const weddingChartButtons = document.querySelectorAll("[data-wedding-chart]");
const weddingAllocationButtons = document.querySelectorAll("[data-wedding-allocation]");

let weddingChartMode = "category";
let editingWeddingRecordId = null;
let weddingRecordMode = "expense";


const annualEntryAddBtn =
  $("annual-entry-add-btn");


const annualEntryModal =
  $("annual-entry-modal");


const annualEntryModalTitle =
  $("annual-entry-modal-title");


const annualEntryTypeGroup =
  $("annual-entry-type-group");


const closeAnnualEntryModalBtn =
  $("close-annual-entry-modal-btn");


const annualEntryDate =
  $("annual-entry-date");


const annualEntryType =
  $("annual-entry-type");


const annualEntryCategory =
  $("annual-entry-category");


const annualEntryAmount =
  $("annual-entry-amount");


const annualEntryDescription =
  $("annual-entry-description");


const saveAnnualEntryBtn =
  $("save-annual-entry-btn");


// =====================================================
// 공통 함수
// =====================================================

function showScreen(
  screen
) {

  allScreens.forEach(
    (item) => {

      item.hidden =
        true;

    }
  );


  if (
    screen
  ) {

    screen.hidden =
      false;

    const isBudgetScreen =
      screen === appScreen ||
      screen === annualScreen ||
      screen === weddingScreen;

    document.body.classList.toggle(
      "app-navigation-visible",
      isBudgetScreen
    );

    const appNavName =
      screen === appScreen
        ? "monthly"
        : screen === annualScreen
          ? "annual"
          : screen === weddingScreen
            ? "wedding"
            : null;

    if (appNavName) {

      setAppBottomNavActive(appNavName);

    }

    updateScrollTopButton();

  }

}


function finishAppStartup() {

  document.body.classList.add(
    "app-startup-ready"
  );

  appStartupScreen?.setAttribute(
    "hidden",
    ""
  );

}


function setAppBottomNavActive(viewName) {

  if (!isNativeApp && !isAppPreview) return;

  appBottomNavButtons.forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.appNav === viewName
    );
  });

}


function returnToMonthlyScreen({ fromHistory = false } = {}) {

  detailUserUid = null;

  showScreen(appScreen);
  renderApp();

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  if (
    !isNativeApp &&
    !fromHistory &&
    window.history.state?.[APP_HISTORY_STATE_KEY]?.screen === "person-detail"
  ) {
    window.history.back();
  }

}


function handleBrowserBackNavigation(event) {

  const viewState =
    event.state?.[APP_HISTORY_STATE_KEY];

  if (viewState?.screen === "person-detail" && viewState.uid) {
    openPersonDetail(viewState.uid, { fromHistory: true });
    return;
  }

  returnToMonthlyScreen({ fromHistory: true });

}


function prepareBrowserDetailHistory(uid) {

  if (isNativeApp || !window.history?.pushState) return;

  window.history.pushState(
    {
      ...(window.history.state || {}),
      [APP_HISTORY_STATE_KEY]: {
        screen: "person-detail",
        uid
      }
    },
    "",
    window.location.href
  );

}


function closeOpenOverlayForBack() {

  if (confirmationModal?.classList.contains("show")) {
    closeConfirmation(false);
    return true;
  }

  if (groupExpenseDetailModal?.classList.contains("show")) {
    openedExpenseGroupDetail = null;
    setGroupDetailScrollLock(false);
    groupExpenseDetailModal.classList.remove("show");
    return true;
  }

  const openModal = [
    expenseModal,
    budgetModal,
    categoryModal,
    settingsModal,
    annualEntryModal,
    monthlyIncomeHistoryModal,
    annualGoalModal,
    assetDetailModal,
    themeHelpModal,
    weddingRecordModal
  ].find((modal) => modal?.classList.contains("show"));

  if (!openModal) return false;

  openModal.classList.remove("show");
  return true;

}


async function handleNativeBackButton() {

  if (closeOpenOverlayForBack()) return;

  if (!personDetailScreen?.hidden) {
    returnToMonthlyScreen();
    return;
  }

  const confirmed =
    await showAppExitConfirmation();

  if (confirmed) {
    nativeApp?.exitApp?.();
  }

}


function initializeBackNavigation() {

  if (!isNativeApp && window.history?.replaceState) {
    const viewState =
      window.history.state?.[APP_HISTORY_STATE_KEY];

    if (!viewState) {
      window.history.replaceState(
        {
          ...(window.history.state || {}),
          [APP_HISTORY_STATE_KEY]: {
            screen: "monthly"
          }
        },
        "",
        window.location.href
      );
    }

    window.addEventListener("popstate", handleBrowserBackNavigation);
  }

  nativeApp?.addListener?.("backButton", handleNativeBackButton)
    .catch((error) => {
      console.error("앱 뒤로가기 연결 실패:", error);
    });

}


function syncAppModalScrollLock() {

  if (!isNativeApp && !isAppPreview) return;

  const hasOpenPopup =
    [...document.querySelectorAll(".modal.show")]
      .some((modal) => modal !== settingsModal);

  document.documentElement.classList.toggle(
    "app-modal-open",
    hasOpenPopup
  );

  document.body.classList.toggle(
    "app-modal-open",
    hasOpenPopup
  );

}


function initializeModalScrollLock() {

  if (!isNativeApp && !isAppPreview) return;

  const observer =
    new MutationObserver(syncAppModalScrollLock);

  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ["class"]
  });

  syncAppModalScrollLock();

}


function closeAllModals() {

  closeConfirmation(false);
  setGroupDetailScrollLock(false);

  [
    expenseModal,
    budgetModal,
    categoryModal,
    settingsModal,
    annualEntryModal,
    monthlyIncomeHistoryModal,
    annualGoalModal,
    assetDetailModal,
    themeHelpModal,
    weddingRecordModal
  ]
    .filter(
      Boolean
    )
    .forEach(
      (modal) => {

        modal.classList.remove(
          "show"
        );

      }
    );

}


function setGroupDetailScrollLock(isLocked) {

  document.documentElement.classList.toggle(
    "detail-modal-open",
    isLocked
  );

  document.body.classList.toggle(
    "detail-modal-open",
    isLocked
  );

}


function closeConfirmation(confirmed = false) {

  confirmationModal?.classList.remove("show");

  const resolve =
    confirmationResolver;

  confirmationResolver =
    null;

  resolve?.(confirmed);

}


function showConfirmation({
  title,
  message,
  confirmLabel,
  icon
}) {

  if (!confirmationModal) {
    return Promise.resolve(window.confirm(message));
  }

  if (confirmationResolver) {
    closeConfirmation(false);
  }

  confirmationTitle.textContent =
    title;

  confirmationMessage.textContent =
    message || "";

  confirmationMessage.hidden =
    !message;

  if (confirmationIcon) {
    confirmationIcon.textContent =
      icon;
  }

  confirmationConfirmBtn.textContent =
    confirmLabel;

  confirmationModal.classList.add("show");

  return new Promise((resolve) => {
    confirmationResolver = resolve;
  });

}


function showDeleteConfirmation(message) {

  return showConfirmation({
    title: "삭제하시겠습니까?",
    message: message || "삭제한 내용은 되돌릴 수 없어요.",
    confirmLabel: "네, 삭제할게요",
    icon: "🗑️"
  });

}


function showAppExitConfirmation() {

  return showConfirmation({
    title: "앱을 종료하시겠습니까?",
    message: "",
    confirmLabel: "네",
    icon: "👋"
  });

}


confirmationCancelBtn?.addEventListener("click", () => closeConfirmation(false));
confirmationConfirmBtn?.addEventListener("click", () => closeConfirmation(true));
confirmationModal?.addEventListener("click", (event) => {
  if (event.target === confirmationModal) closeConfirmation(false);
});


function parseMoney(
  value
) {

  const onlyNumbers =
    String(
      value ?? ""
    )
      .replace(
        /[^0-9]/g,
        ""
      );


  return onlyNumbers
    ? Number(
        onlyNumbers
      )
    : 0;

}


function formatMoneyInput(
  value
) {

  const number =
    parseMoney(
      value
    );


  return number
    ? number.toLocaleString(
        "ko-KR"
      )
    : "";

}


function formatWon(
  value
) {

  return `${Number(
    value ||
    0
  ).toLocaleString(
    "ko-KR"
  )}원`;

}


function attachMoneyFormatter(
  input
) {

  if (
    !input ||
    input.dataset.moneyFormatter ===
      "true"
  ) {

    return;

  }


  input.dataset.moneyFormatter =
    "true";


  input.addEventListener(
    "input",
    function () {

      this.value =
        formatMoneyInput(
          this.value
        );

    }
  );

}


function configureSequentialInputFlow(modal, selectors) {

  if (!modal) return;

  const getFields = () =>
    selectors
      .flatMap((selector) =>
        [...modal.querySelectorAll(selector)]
      )
      .filter((field) =>
        !field.disabled &&
        !field.hidden &&
        !field.closest("[hidden]")
      );

  getFields().forEach((field, index, fields) => {
    // 화면에 보이는 입력 순서와 키보드의 다음 순서를 맞춰요.
    field.tabIndex = 10 + index;

    if (field.matches('input[type="text"], textarea')) {
      field.lang = "ko";
    }

    if (field.matches("input, select, textarea")) {
      field.setAttribute(
        "enterkeyhint",
        index === fields.length - 1 ? "done" : "next"
      );
    }

    if (field.dataset.sequentialFlow === "true") return;

    field.dataset.sequentialFlow = "true";

    field.addEventListener("keydown", (event) => {
      if (
        event.key !== "Enter" ||
        event.isComposing ||
        !field.matches("input, select, textarea")
      ) {
        return;
      }

      const fieldsNow = getFields();
      const currentIndex = fieldsNow.indexOf(field);
      const nextField = fieldsNow[currentIndex + 1];

      if (!nextField) return;

      event.preventDefault();
      nextField.focus();
    });
  });

}


function initializeEntryInputFlow() {

  configureSequentialInputFlow(expenseModal, [
    "#expense-group",
    "#expense-date",
    "#expense-description",
    "#expense-amount",
    "#expense-category",
    "[data-type]",
    "#private-expense-toggle",
    "#payer-me-btn",
    "#payer-partner-btn",
    "#save-expense"
  ]);

  configureSequentialInputFlow(weddingRecordModal, [
    "#wedding-record-date",
    "#wedding-record-description",
    "#wedding-record-amount",
    "#wedding-record-category",
    "#wedding-record-memo",
    "[data-wedding-allocation]",
    "#wedding-depositor-options input",
    "#wedding-record-payer",
    "#save-wedding-record-btn"
  ]);

  configureSequentialInputFlow(annualEntryModal, [
    "#annual-entry-date",
    "#annual-entry-type",
    "#annual-entry-category",
    "#annual-entry-amount",
    "#annual-entry-description",
    "#save-annual-entry-btn"
  ]);

}


function escapeHtml(
  text
) {

  const div =
    document.createElement(
      "div"
    );


  div.textContent =
    String(
      text ?? ""
    );


  return div.innerHTML;

}


// =====================================================
// 월 관련
// =====================================================

function getMonthKey() {

  return (
    `${selectedYear}-` +
    String(
      selectedMonth
    )
      .padStart(
        2,
        "0"
      )
  );

}


function updateMonthTitle() {

  if (
    currentMonthTitle
  ) {

    currentMonthTitle.textContent =
      "";


    currentMonthTitle.innerHTML =
      `${selectedYear}년 ${selectedMonth}월`;

  }

}


function getDefaultDate() {

  const now =
    new Date();


  const month =
    String(
      selectedMonth
    )
      .padStart(
        2,
        "0"
      );


  let day =
    "01";


  if (
    now.getFullYear() ===
      selectedYear
    &&
    now.getMonth() + 1 ===
      selectedMonth
  ) {

    day =
      String(
        now.getDate()
      )
        .padStart(
          2,
          "0"
        );

  }


  return (
    `${selectedYear}-${month}-${day}`
  );

}


function getTodayDate() {

  const now =
    new Date();

  const month =
    String(now.getMonth() + 1).padStart(2, "0");

  const day =
    String(now.getDate()).padStart(2, "0");

  return `${now.getFullYear()}-${month}-${day}`;

}


function getRecentExpenseDateStorageKey() {

  return [
    "wallet-keeper-recent-expense-date",
    coupleId || "no-couple",
    currentUser?.uid || "no-user"
  ].join(":");

}


function getRecentExpenseDate() {

  try {

    const saved =
      JSON.parse(
        localStorage.getItem(
          getRecentExpenseDateStorageKey()
        ) || "null"
      );

    const isValidDate =
      /^\d{4}-\d{2}-\d{2}$/.test(saved?.date || "");

    const isRecent =
      Number.isFinite(saved?.savedAt) &&
      Date.now() - saved.savedAt >= 0 &&
      Date.now() - saved.savedAt <= RECENT_EXPENSE_DATE_TTL_MS;

    if (isValidDate && isRecent) {

      return saved.date;

    }


    localStorage.removeItem(
      getRecentExpenseDateStorageKey()
    );

  }

  catch (error) {

    // 브라우저 저장공간을 쓸 수 없어도 날짜 입력 기능은 정상 동작합니다.
  }


  return null;

}


function rememberRecentExpenseDate(date) {

  try {

    localStorage.setItem(
      getRecentExpenseDateStorageKey(),
      JSON.stringify({
        date,
        savedAt: Date.now()
      })
    );

  }

  catch (error) {

    // 저장공간 접근이 막힌 환경에서는 오늘 날짜를 기본값으로 사용합니다.
  }

}


// =====================================================
// 진행바
// =====================================================

function setProgress(
  element,
  percent
) {

  if (
    !element
  ) {

    return;

  }


  const safePercent =
    Number.isFinite(
      percent
    )
      ? percent
      : 0;


  element.style.width =
    `${Math.min(
      Math.max(
        safePercent,
        0
      ),
      100
    )}%`;


  element.classList.remove(
    "warning",
    "danger"
  );


  if (
    safePercent >=
    100
  ) {

    element.classList.add(
      "danger"
    );

  }

  else if (
    safePercent >=
    80
  ) {

    element.classList.add(
      "warning"
    );

  }

}


function getUsagePercent(
  used,
  budget
) {

  if (
    !budget ||
    budget <= 0
  ) {

    return 0;

  }


  return Math.round(
    (
      used /
      budget
    ) *
    100
  );

}


// =====================================================
// 월간 지출 바구니
// 기존 지출에는 expenseGroup 값이 없으므로 생활비로 처리합니다.
// =====================================================

const monthlyGroups = [

  { key: "fixed", label: "고정지출", emoji: "📌", help: "기름값, 보험, 휴대폰 요금, 구독료처럼 매달 반복되는 돈이에요." },
  { key: "prepared", label: "준비지출", emoji: "🌿", help: "명절·부모님 용돈·경조사처럼 미리 예상해 준비하는 돈이에요." },
  { key: "special", label: "특별지출", emoji: "✨", help: "여행, 선물, 자동차 수리처럼 갑자기 생기거나 큰 지출이에요." }

];


const MONTHLY_GROUP_MY_ONLY_STORAGE_PREFIX =
  "wallet-keeper-monthly-group-my-only";


function getMonthlyGroupMyOnly(groupKey) {

  if (!currentUser?.uid) return false;

  try {
    return window.localStorage.getItem(
      `${MONTHLY_GROUP_MY_ONLY_STORAGE_PREFIX}:${currentUser.uid}:${groupKey}`
    ) === "true";
  } catch {
    return false;
  }

}


function setMonthlyGroupMyOnly(groupKey, enabled) {

  if (!currentUser?.uid) return;

  try {
    window.localStorage.setItem(
      `${MONTHLY_GROUP_MY_ONLY_STORAGE_PREFIX}:${currentUser.uid}:${groupKey}`,
      String(enabled)
    );
  } catch (error) {
    console.warn("내 지출 보기 설정을 저장하지 못했어요.", error);
  }

}


function getExpenseGroup(
  expense
) {

  return expense?.expenseGroup || "living";

}


function getGroupBudget(
  groupKey
) {

  if (
    groupKey === "living"
  ) {

    return Number(
      monthlySettings.sharedBudget || 0
    );

  }


  return Number(
    monthlySettings.groupBudgets?.[groupKey] || 0
  );

}


function getPersonalGroupBudget(
  uid,
  groupKey
) {

  if (!uid) {
    return 0;
  }

  const personalBudget =
    monthlySettings
      .personalGroupBudgets?.[uid]?.[groupKey];

  // 기존에 설정해둔 공동 지출 예산은 개인 예산을 처음 설정하기 전까지 보여줘요.
  return Number(
    personalBudget ??
    monthlySettings.groupBudgets?.[groupKey] ??
    0
  );

}


// =====================================================
// 카테고리 / 프로필
// =====================================================

function categoryLabel(category) {
  return category.displayName || category.name;
}

function categoryNameTaken(name, except) {
  return categories.some(category =>
    category !== except &&
    (category.name === name || categoryLabel(category) === name)
  );
}

function getCategoryInfo(
  name
) {

  return (
    categories.find(
      (category) =>
        category.name ===
        name
    )

    ||

    {
      name:
        name ||
        "기타",

      emoji:
        "📌",

      isDefault:
        false
    }
  );

}


function getProfileByUid(
  uid
) {

  if (
    !uid
  ) {

    return null;

  }


  if (
    myProfile?.uid ===
    uid
  ) {

    return myProfile;

  }


  if (
    partnerProfile?.uid ===
    uid
  ) {

    return partnerProfile;

  }


  return null;

}


// 화면에 표시할 이름은 설정에서 정한 별명을 우선 사용하고,
// 별명이 비어 있는 기존 계정만 아이디(이메일 앞부분)로 보완한다.
function getProfileDisplayName(
  profile,
  fallback
) {

  const nickname =
    String(profile?.nickname || "").trim();

  if (
    nickname
  ) {

    return nickname;

  }


  const accountId =
    String(profile?.email || "")
      .split("@")
      .shift()
      ?.trim();

  return accountId || fallback;

}


function getPartnerUid() {

  if (
    !currentCouple?.members ||
    !currentUser
  ) {

    return null;

  }


  return (
    currentCouple.members.find(
      (uid) =>
        uid !==
        currentUser.uid
    )

    ||

    null
  );

}


// =====================================================
// 비공개 설명
// =====================================================

function getPublicDescription(
  expense
) {

  if (
    !expense
  ) {

    return "";

  }


  if (
    !expense.isPrivate
  ) {

    return (
      expense.description ||
      ""
    );

  }


  if (
    expense.payerUid ===
    currentUser?.uid
  ) {

    return (
      privateDetails[
        expense.id
      ]

      ||

      ""
    );

  }


  return "";

}


function getExpenseDisplayTitle(
  expense
) {

  const category =
    getCategoryInfo(
      expense.category
    );


  const description =
    getPublicDescription(
      expense
    );


  if (
    description
  ) {

    return description;

  }


  return (
    `${category.emoji} ${categoryLabel(category)}`
  );

}


function typeLabel(
  type
) {

  return (
    type ===
      "together"

      ? "같이"

      : "혼자"
  );

}


// =====================================================
// 현재 월 지출
// =====================================================

function getCurrentMonthExpenses() {

  const monthKey =
    getMonthKey();


  return expenses.filter(
    (expense) =>
      expense.monthKey === monthKey &&
      isLivingExpenseGroup(
        getExpenseGroup(expense)
      )
  );

}


// =====================================================
// 한 달 진행률
// =====================================================

function getMonthProgress() {

  const now =
    new Date();


  const selectedStart =
    new Date(
      selectedYear,
      selectedMonth - 1,
      1
    );


  const currentStart =
    new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );


  if (
    selectedStart <
    currentStart
  ) {

    return 100;

  }


  if (
    selectedStart >
    currentStart
  ) {

    return 0;

  }


  const daysInMonth =
    new Date(
      selectedYear,
      selectedMonth,
      0
    )
      .getDate();


  return Math.round(
    (
      now.getDate() /
      daysInMonth
    ) *
    100
  );

}


// =====================================================
// 거래 정렬
// =====================================================

function getCreatedAtMillis(
  expense
) {

  const value =
    expense?.createdAt;


  if (
    !value
  ) {

    return 0;

  }


  if (
    typeof value.toMillis ===
    "function"
  ) {

    return value.toMillis();

  }


  if (
    typeof value.seconds ===
    "number"
  ) {

    return (
      value.seconds *
      1000
    );

  }


  const parsed =
    new Date(
      value
    )
      .getTime();


  return Number.isFinite(
    parsed
  )
    ? parsed
    : 0;

}


function sortExpenseList(
  list,
  mode = "date-desc"
) {

  const copied =
    [...list];


  // 입력순
  if (
    mode ===
    "created-desc"
  ) {

    return copied.sort(
      (a, b) =>
        getCreatedAtMillis(
          b
        )
        -
        getCreatedAtMillis(
          a
        )
    );

  }


  // 날짜순
  // 날짜가 같으면 최근 입력한 것이 위

  return copied.sort(
    (a, b) => {

      const dateCompare =
        String(
          b.date ||
          ""
        )
          .localeCompare(
            String(
              a.date ||
              ""
            )
          );


      if (
        dateCompare !==
        0
      ) {

        return dateCompare;

      }


      return (
        getCreatedAtMillis(
          b
        )
        -
        getCreatedAtMillis(
          a
        )
      );

    }
  );

}

// =====================================================
// 지출 수정 / 삭제 권한
// 작성자 또는 결제자 모두 수정 / 삭제 가능
// =====================================================

function canCurrentUserManageExpense(
  expense
) {

  if (
    !currentUser ||
    !expense
  ) {

    return false;

  }


  const isPayer =
    expense.payerUid ===
    currentUser.uid;


  const isCreator =
    expense.createdByUid ===
    currentUser.uid;


  return (
    isPayer ||
    isCreator
  );

}


// =====================================================
// Firestore 경로
// =====================================================

function userDocRef(
  uid
) {

  return doc(
    db,
    "users",
    uid
  );

}


function coupleDocRef() {

  return doc(
    db,
    "couples",
    coupleId
  );

}


function expensesCollectionRef() {

  return collection(
    db,
    "couples",
    coupleId,
    "expenses"
  );

}


function monthlySettingsDocRef() {

  return doc(
    db,
    "couples",
    coupleId,
    "monthlySettings",
    getMonthKey()
  );

}


function categorySettingsDocRef() {

  return doc(
    db,
    "couples",
    coupleId,
    "settings",
    "categories"
  );

}


function privateDetailsCollectionRef(
  uid = currentUser.uid
) {

  return collection(
    db,
    "users",
    uid,
    "privateExpenseDetails"
  );

}


function privateDetailDocRef(
  expenseId,
  uid = currentUser.uid
) {

  return doc(
    db,
    "users",
    uid,
    "privateExpenseDetails",
    expenseId
  );

}


function annualEntriesCollectionRef() {

  // Firebase 규칙을 새로 건드리지 않아도 되도록, 월간 개인 내역과
  // 동일한 개인 보관함 안에 연간 기록을 저장합니다.
  return privateDetailsCollectionRef();

}


function annualSettingsDocRef() {

  return doc(
    privateDetailsCollectionRef(),
    `annual-settings-${selectedAnnualYear}`
  );

}


// =====================================================
// 초대코드 생성
// =====================================================

function createRandomCode(
  length = 6
) {

  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";


  let result =
    "";


  for (
    let i = 0;
    i < length;
    i++
  ) {

    result +=
      chars[
        Math.floor(
          Math.random() *
          chars.length
        )
      ];

  }


  return result;

}


async function makeUniqueInviteCode() {

  for (
    let attempt = 0;
    attempt < 10;
    attempt++
  ) {

    const code =
      createRandomCode(
        6
      );


    const inviteSnapshot =
      await getDoc(
        doc(
          db,
          "invites",
          code
        )
      );


    if (
      !inviteSnapshot.exists()
    ) {

      return code;

    }

  }


  throw new Error(
    "초대코드를 만들지 못했습니다."
  );

}


// =====================================================
// 로그인
// =====================================================

async function login() {

  const email =
    loginEmail
      .value
      .trim();


  const password =
    loginPassword.value;


  loginError.textContent =
    "";


  if (
    !email ||
    !password
  ) {

    loginError.textContent =
      "이메일과 비밀번호를 입력해주세요.";

    return;

  }


  try {

    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );


    loginPassword.value =
      "";

  }

  catch (error) {

    console.error(
      "로그인 실패:",
      error
    );


    loginError.textContent =
      "이메일 또는 비밀번호를 확인해주세요.";

  }

}


loginBtn.addEventListener(
  "click",
  login
);


loginPassword.addEventListener(
  "keydown",
  (event) => {

    if (
      event.key ===
      "Enter"
    ) {

      login();

    }

  }
);
// =====================================================
// 비밀번호 재설정
// =====================================================

showPasswordResetBtn.addEventListener(
  "click",
  () => {

    passwordResetMessage.textContent =
      "";


    passwordResetMessage.classList.remove(
      "success",
      "error"
    );


    passwordResetEmail.value =
      loginEmail.value.trim();


    showScreen(
      passwordResetScreen
    );


    passwordResetEmail.focus();

  }
);


passwordResetBackBtn.addEventListener(
  "click",
  () => {

    passwordResetMessage.textContent =
      "";


    passwordResetMessage.classList.remove(
      "success",
      "error"
    );


    showScreen(
      loginScreen
    );

  }
);


async function sendResetEmail() {

  const email =
    passwordResetEmail
      .value
      .trim();


  passwordResetMessage.textContent =
    "";


  passwordResetMessage.classList.remove(
    "success",
    "error"
  );


  if (
    !email
  ) {

    passwordResetMessage.textContent =
      "이메일을 입력해주세요.";


    passwordResetMessage.classList.add(
      "error"
    );


    return;

  }


  try {

    sendPasswordResetBtn.disabled =
      true;


    sendPasswordResetBtn.textContent =
      "보내는 중...";


    await sendPasswordResetEmail(
      auth,
      email
    );


    passwordResetMessage.textContent =
      "비밀번호 재설정 메일을 보냈어요. 메일함을 확인해주세요.";


    passwordResetMessage.classList.add(
      "success"
    );

  }

  catch (error) {

    console.error(
      "비밀번호 재설정 메일 전송 실패:",
      error
    );


    if (
      error.code ===
      "auth/invalid-email"
    ) {

      passwordResetMessage.textContent =
        "이메일 형식을 확인해주세요.";

    }

    else if (
      error.code ===
      "auth/too-many-requests"
    ) {

      passwordResetMessage.textContent =
        "요청이 너무 많아요. 잠시 후 다시 시도해주세요.";

    }

    else {

      passwordResetMessage.textContent =
        "메일을 보내지 못했어요. 이메일을 확인한 뒤 다시 시도해주세요.";

    }


    passwordResetMessage.classList.add(
      "error"
    );

  }

  finally {

    sendPasswordResetBtn.disabled =
      false;


    sendPasswordResetBtn.textContent =
      "재설정 메일 보내기";

  }

}


sendPasswordResetBtn.addEventListener(
  "click",
  sendResetEmail
);


passwordResetEmail.addEventListener(
  "keydown",
  (event) => {

    if (
      event.key ===
      "Enter"
    ) {

      sendResetEmail();

    }

  }
);


// =====================================================
// 회원가입 화면
// =====================================================

showSignupBtn.addEventListener(
  "click",
  () => {

    signupError.textContent =
      "";


    signupEmail.value =
      loginEmail.value.trim();


    signupPassword.value =
      "";


    signupPasswordConfirm.value =
      "";


    showScreen(
      signupScreen
    );


    signupEmail.focus();

  }
);


signupBackBtn.addEventListener(
  "click",
  () => {

    signupError.textContent =
      "";


    showScreen(
      loginScreen
    );

  }
);


// =====================================================
// 회원가입
// =====================================================

async function signup() {

  const email =
    signupEmail
      .value
      .trim();


  const password =
    signupPassword.value;


  const confirmPassword =
    signupPasswordConfirm.value;


  signupError.textContent =
    "";


  if (
    !email ||
    !password ||
    !confirmPassword
  ) {

    signupError.textContent =
      "모든 항목을 입력해주세요.";


    return;

  }


  if (
    password !==
    confirmPassword
  ) {

    signupError.textContent =
      "비밀번호가 서로 달라요.";


    return;

  }


  if (
    password.length <
    6
  ) {

    signupError.textContent =
      "비밀번호는 6자리 이상 입력해주세요.";


    return;

  }


  try {

    const credential =
      await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );


    await setDoc(
      userDocRef(
        credential.user.uid
      ),
      {

        email,

        nickname:
          "",

        icon:
          "🩷",

        coupleId:
          null,

        createdAt:
          serverTimestamp()

      }
    );


    signupPassword.value =
      "";


    signupPasswordConfirm.value =
      "";

  }

  catch (error) {

    console.error(
      "회원가입 실패:",
      error
    );


    if (
      error.code ===
      "auth/email-already-in-use"
    ) {

      signupError.textContent =
        "이미 가입된 이메일이에요.";

    }

    else if (
      error.code ===
      "auth/invalid-email"
    ) {

      signupError.textContent =
        "이메일 형식을 확인해주세요.";

    }

    else if (
      error.code ===
      "auth/weak-password"
    ) {

      signupError.textContent =
        "비밀번호를 조금 더 길게 설정해주세요.";

    }

    else {

      signupError.textContent =
        "회원가입에 실패했어요. 잠시 후 다시 시도해주세요.";

    }

  }

}


signupBtn.addEventListener(
  "click",
  signup
);


signupPasswordConfirm.addEventListener(
  "keydown",
  (event) => {

    if (
      event.key ===
      "Enter"
    ) {

      signup();

    }

  }
);


// =====================================================
// 프로필 아이콘 선택
// =====================================================

function clearActiveIconButtons(
  buttons
) {

  buttons.forEach(
    (button) => {

      button.classList.remove(
        "active"
      );

    }
  );

}


profileIconButtons.forEach(
  (button) => {

    button.addEventListener(
      "click",
      () => {

        clearActiveIconButtons(
          profileIconButtons
        );


        button.classList.add(
          "active"
        );


        selectedProfileIcon =
          button.dataset.icon;


        if (
          customProfileIcon
        ) {

          customProfileIcon.value =
            "";

        }

      }
    );

  }
);


if (
  customProfileIcon
) {

  customProfileIcon.addEventListener(
    "input",
    () => {

      const value =
        customProfileIcon
          .value
          .trim();


      if (
        value
      ) {

        clearActiveIconButtons(
          profileIconButtons
        );


        selectedProfileIcon =
          value;

      }

    }
  );

}


settingsIconButtons.forEach(
  (button) => {

    button.addEventListener(
      "click",
      () => {

        clearActiveIconButtons(
          settingsIconButtons
        );


        button.classList.add(
          "active"
        );


        selectedSettingsIcon =
          button.dataset.icon;


        if (
          customSettingsIcon
        ) {

          customSettingsIcon.value =
            "";

        }

      }
    );

  }
);


if (
  customSettingsIcon
) {

  customSettingsIcon.addEventListener(
    "input",
    () => {

      const value =
        customSettingsIcon
          .value
          .trim();


      if (
        value
      ) {

        clearActiveIconButtons(
          settingsIconButtons
        );


        selectedSettingsIcon =
          value;

      }

    }
  );

}


// =====================================================
// 최초 프로필 저장
// =====================================================

async function saveInitialProfile() {

  const nickname =
    profileNickname
      .value
      .trim();


  const customIcon =
    customProfileIcon
      ?.value
      .trim();


  const icon =
    customIcon

    ||

    selectedProfileIcon

    ||

    "🩷";


  profileError.textContent =
    "";


  if (
    !nickname
  ) {

    profileError.textContent =
      "닉네임을 입력해주세요.";


    return;

  }


  try {

    await updateDoc(
      userDocRef(
        currentUser.uid
      ),
      {

        nickname,

        icon

      }
    );


    await loadMyProfile();


    showCoupleSetupScreen();

  }

  catch (error) {

    console.error(
      "프로필 저장 실패:",
      error
    );


    profileError.textContent =
      "프로필을 저장하지 못했어요.";

  }

}


saveProfileBtn.addEventListener(
  "click",
  saveInitialProfile
);


// =====================================================
// 내 프로필 불러오기
// =====================================================

async function loadMyProfile() {

  if (
    !currentUser
  ) {

    return null;

  }


  const snapshot =
    await getDoc(
      userDocRef(
        currentUser.uid
      )
    );


  if (
    !snapshot.exists()
  ) {

    await setDoc(
      userDocRef(
        currentUser.uid
      ),
      {

        email:
          currentUser.email ||
          "",

        nickname:
          "",

        icon:
          "🩷",

        coupleId:
          null,

        createdAt:
          serverTimestamp()

      }
    );


    myProfile = {

      uid:
        currentUser.uid,

      email:
        currentUser.email ||
        "",

      nickname:
        "",

      icon:
        "🩷",

      coupleId:
        null

    };


    return myProfile;

  }


  myProfile = {

    uid:
      snapshot.id,

    ...snapshot.data()

  };


  return myProfile;

}


// =====================================================
// 커플 연결 준비 화면
// =====================================================

function showCoupleSetupScreen() {

  if (
    !myProfile
  ) {

    return;

  }


  if (
    setupMyIcon
  ) {

    setupMyIcon.textContent =
      myProfile.icon ||
      "🩷";

  }


  if (
    setupMyNickname
  ) {

    setupMyNickname.textContent =
      myProfile.nickname ||
      "나";

  }


  showScreen(
    coupleSetupScreen
  );

}


// =====================================================
// 커플 생성
// =====================================================

async function createCouple() {

  if (
    !currentUser ||
    !myProfile
  ) {

    return;

  }


  try {

    createCoupleBtn.disabled =
      true;


    createCoupleBtn.textContent =
      "만드는 중...";


    const inviteCode =
      await makeUniqueInviteCode();


    const newCoupleRef =
      doc(
        collection(
          db,
          "couples"
        )
      );


    await setDoc(
      newCoupleRef,
      {

        inviteCode,

        members: [
          currentUser.uid
        ],

        createdAt:
          serverTimestamp()

      }
    );


    await setDoc(
      doc(
        db,
        "invites",
        inviteCode
      ),
      {

        coupleId:
          newCoupleRef.id,

        createdBy:
          currentUser.uid,

        createdAt:
          serverTimestamp()

      }
    );


    await updateDoc(
      userDocRef(
        currentUser.uid
      ),
      {

        coupleId:
          newCoupleRef.id

      }
    );


    coupleId =
      newCoupleRef.id;


    myProfile.coupleId =
      newCoupleRef.id;


    currentCouple = {

      id:
        newCoupleRef.id,

      inviteCode,

      members: [
        currentUser.uid
      ]

    };


    inviteCodeElement.textContent =
      inviteCode;


    showScreen(
      inviteScreen
    );

  }

  catch (error) {

    console.error(
      "커플 생성 실패:",
      error
    );


    alert(
      "커플 공간을 만들지 못했어요."
    );

  }

  finally {

    createCoupleBtn.disabled =
      false;


    createCoupleBtn.textContent =
      "초대코드 만들기";

  }

}


createCoupleBtn.addEventListener(
  "click",
  createCouple
);


// =====================================================
// 초대코드 복사
// =====================================================

copyInviteCodeBtn.addEventListener(
  "click",
  async () => {

    const code =
      inviteCodeElement
        .textContent
        .trim();


    if (
      !code
    ) {

      return;

    }


    try {

      await navigator.clipboard.writeText(
        code
      );


      const originalText =
        copyInviteCodeBtn.textContent;


      copyInviteCodeBtn.textContent =
        "복사 완료!";


      setTimeout(
        () => {

          copyInviteCodeBtn.textContent =
            originalText;

        },
        1500
      );

    }

    catch (error) {

      console.error(
        "초대코드 복사 실패:",
        error
      );


      alert(
        `초대코드: ${code}`
      );

    }

  }
);


// =====================================================
// 커플 연결 화면 열기
// =====================================================

showJoinCoupleBtn.addEventListener(
  "click",
  () => {

    joinCodeInput.value =
      "";


    joinError.textContent =
      "";


    showScreen(
      joinCoupleScreen
    );


    joinCodeInput.focus();

  }
);


joinBackBtn.addEventListener(
  "click",
  () => {

    joinError.textContent =
      "";


    showCoupleSetupScreen();

  }
);


// =====================================================
// 초대코드로 커플 연결
// =====================================================

async function joinCouple() {

  const code =
    joinCodeInput
      .value
      .trim()
      .toUpperCase();


  joinError.textContent =
    "";


  if (
    !code
  ) {

    joinError.textContent =
      "초대코드를 입력해주세요.";


    return;

  }


  try {

    joinCoupleBtn.disabled =
      true;


    joinCoupleBtn.textContent =
      "연결 중...";


    const inviteSnapshot =
      await getDoc(
        doc(
          db,
          "invites",
          code
        )
      );


    if (
      !inviteSnapshot.exists()
    ) {

      joinError.textContent =
        "초대코드를 찾을 수 없어요.";


      return;

    }


    const inviteData =
      inviteSnapshot.data();


    const targetCoupleId =
      inviteData.coupleId;


    if (
      !targetCoupleId
    ) {

      joinError.textContent =
        "초대코드 정보가 올바르지 않아요.";


      return;

    }


    const targetCoupleRef =
      doc(
        db,
        "couples",
        targetCoupleId
      );


    const coupleSnapshot =
      await getDoc(
        targetCoupleRef
      );


    if (
      !coupleSnapshot.exists()
    ) {

      joinError.textContent =
        "커플 공간을 찾을 수 없어요.";


      return;

    }


    const coupleData =
      coupleSnapshot.data();


    const members =
      coupleData.members ||
      [];


    if (
      members.length >= 2
      &&
      !members.includes(
        currentUser.uid
      )
    ) {

      joinError.textContent =
        "이미 두 사람이 연결된 초대코드예요.";


      return;

    }


    await updateDoc(
      targetCoupleRef,
      {

        members:
          arrayUnion(
            currentUser.uid
          )

      }
    );


    await updateDoc(
      userDocRef(
        currentUser.uid
      ),
      {

        coupleId:
          targetCoupleId

      }
    );


    coupleId =
      targetCoupleId;


    myProfile.coupleId =
      targetCoupleId;


    await startCoupleApp();

  }

  catch (error) {

    console.error(
      "커플 연결 실패:",
      error
    );


    joinError.textContent =
      "커플 연결에 실패했어요.";

  }

  finally {

    joinCoupleBtn.disabled =
      false;


    joinCoupleBtn.textContent =
      "연결하기";

  }

}


joinCoupleBtn.addEventListener(
  "click",
  joinCouple
);


joinCodeInput.addEventListener(
  "keydown",
  (event) => {

    if (
      event.key ===
      "Enter"
    ) {

      joinCouple();

    }

  }
);


// =====================================================
// 초대 화면에서 앱으로
// =====================================================

inviteContinueBtn.addEventListener(
  "click",
  async () => {

    await startCoupleApp();

  }
);


// =====================================================
// 로그아웃
// =====================================================

function appLockIsAvailable() {

  return Boolean(isNativeApp && nativeBiometric);

}


function isLivingExpenseGroup(groupKey) {

  return groupKey === "living";

}


function updateExpenseFormForGroup() {

  const expenseGroup =
    expenseGroupInput?.value || "living";

  const isLiving =
    isLivingExpenseGroup(
      expenseGroup
    );

  if (expenseCategoryGroup) {
    expenseCategoryGroup.hidden = !isLiving;
  }

  if (expenseDescriptionLabel) {
    expenseDescriptionLabel.textContent =
      isLiving ? "내용" : "품목";
  }

  if (descriptionInput) {
    const itemPlaceholderByGroup = {
      living: "예: 친구와 카페",
      fixed: "예: 월세, 보험료",
      prepared: "예: 축의금 등",
      special: ""
    };

    descriptionInput.placeholder =
      itemPlaceholderByGroup[expenseGroup] || "";
  }

  if (privateExpenseGroup && !isLiving) {
    privateExpenseToggle.checked = false;
  }

  updatePrivacyVisibility();

}


async function makeAppLockPinHash(pin, salt) {

  const encoded = new TextEncoder().encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", encoded);

  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

}


async function readAppLockData() {

  if (!appLockIsAvailable()) return null;

  try {

    const saved = await nativeBiometric.isDataSaved({ key: APP_LOCK_KEY });

    if (!saved.isSaved) return null;

    const result = await nativeBiometric.getData({ key: APP_LOCK_KEY });

    return JSON.parse(result.value);

  } catch (error) {

    console.error("앱 잠금 정보를 불러오지 못했어요.", error);
    return null;

  }

}


async function saveAppLockData(pin) {

  const salt = crypto.randomUUID();
  const pinHash = await makeAppLockPinHash(pin, salt);
  const data = { salt, pinHash, enabledAt: Date.now() };

  await nativeBiometric.setData({
    key: APP_LOCK_KEY,
    value: JSON.stringify(data)
  });

  appLockData = data;

}


function renderAppLockSettings() {

  if (!appLockSettingsSection) return;

  appLockSettingsSection.hidden = !appLockIsAvailable();

  if (!appLockIsAvailable()) return;

  const enabled = Boolean(appLockData);

  appLockStatus.textContent = enabled ? "켜짐" : "꺼짐";
  appLockStatus.classList.toggle("enabled", enabled);
  appLockSettingsBtn.textContent = enabled ? "앱 잠금 해제" : "앱 잠금 설정";

}


function configureAppLockModal(mode) {

  appLockMode = mode;
  appLockPinInput.value = "";
  appLockMessage.textContent = "";
  appLockBiometricBtn.hidden = true;

  const copy = {
    unlock: { title: "지갑지킴이가 잠겨 있어요", description: "4자리 PIN을 입력해 주세요.", button: "PIN으로 열기" },
    "setup-first": { title: "앱 잠금 설정", description: "새로 사용할 4자리 PIN을 입력해 주세요.", button: "다음" },
    "setup-confirm": { title: "PIN을 한 번 더 입력해 주세요", description: "같은 4자리 PIN을 다시 입력하면 설정돼요.", button: "앱 잠금 켜기" },
    disable: { title: "앱 잠금 해제", description: "현재 4자리 PIN을 입력하면 잠금이 꺼져요.", button: "앱 잠금 해제" }
  }[mode];

  appLockTitle.textContent = copy.title;
  appLockDescription.textContent = copy.description;
  appLockSubmitBtn.textContent = copy.button;
  appLockModal.hidden = false;

  requestAnimationFrame(() => appLockPinInput.focus());

}


function hideAppLock() {

  if (appLockModal) appLockModal.hidden = true;

}


function finishAppUnlock() {

  hideAppLock();

  const resolve = appLockResolver;
  appLockResolver = null;

  if (resolve) resolve();

}


async function showBiometricAppUnlock() {

  if (!appLockData || !appLockIsAvailable()) return;

  try {

    const available = await nativeBiometric.isAvailable();
    appLockBiometricBtn.hidden = !available.isAvailable;

  } catch {

    appLockBiometricBtn.hidden = true;

  }

}


async function presentAppLock() {

  if (!appLockData) return;

  configureAppLockModal("unlock");
  await showBiometricAppUnlock();

}


async function waitForAppLockIfNeeded() {

  if (!appLockIsAvailable()) return;

  appLockData = await readAppLockData();
  renderAppLockSettings();

  if (!appLockData) return;

  await new Promise((resolve) => {
    appLockResolver = resolve;
    presentAppLock();
  });

}


async function verifyAppLockPin(pin) {

  if (!appLockData) return false;

  const pinHash = await makeAppLockPinHash(pin, appLockData.salt);

  return pinHash === appLockData.pinHash;

}


async function logout() {

  closeAllModals();


  hideAppLock();


  try {

    await signOut(
      auth
    );

  }

  catch (error) {

    console.error(
      "로그아웃 실패:",
      error
    );

  }

}


logoutBtn.addEventListener(
  "click",
  logout
);


appSettingsLogoutBtn?.addEventListener(
  "click",
  logout
);


setupLogoutBtn.addEventListener(
  "click",
  logout
);


// =====================================================
// 실시간 구독 해제
// =====================================================

function clearSubscriptions() {

  [

    unsubscribeExpenses,
    unsubscribeMonthlySettings,
    unsubscribeCategories,
    unsubscribeCouple,
    unsubscribePartnerProfile,
    unsubscribePrivateDetails,
    unsubscribeAnnualEntries,
    unsubscribeAnnualSettings

  ]
    .filter(
      (unsubscribe) =>
        typeof unsubscribe ===
        "function"
    )
    .forEach(
      (unsubscribe) => {

        unsubscribe();

      }
    );


  unsubscribeExpenses =
    null;


  unsubscribeMonthlySettings =
    null;


  unsubscribeCategories =
    null;


  unsubscribeCouple =
    null;


  unsubscribePartnerProfile =
    null;


  unsubscribePrivateDetails =
    null;


  unsubscribeAnnualEntries =
    null;


  unsubscribeAnnualSettings =
    null;

}


// =====================================================
// 로그인 상태 변화
// =====================================================

onAuthStateChanged(
  auth,
  async (user) => {

    clearSubscriptions();


    currentUser =
      user;


    myProfile =
      null;


    partnerProfile =
      null;


    currentCouple =
      null;


    coupleId =
      null;


    expenses =
      [];


    privateDetails =
      {};


    annualEntries =
      [];


    annualSettings = {

      startAsset: 0,

      assets: [],

      annualBudgets: {}

    };


    monthlySettings = {

      sharedBudget: 0,

      personalBudgets: {}

    };


    categories =
      [...defaultCategories];


    detailUserUid =
      null;


    transactionVisibleCount =
      15;


    if (
      !user
    ) {

      hideAppLock();

      showScreen(
        loginScreen
      );

      finishAppStartup();


      return;

    }


    try {

      await waitForAppLockIfNeeded();

      await loadMyProfile();


      if (
        !myProfile.nickname
      ) {

        profileNickname.value =
          "";


        selectedProfileIcon =
          myProfile.icon ||
          "🩷";


        clearActiveIconButtons(
          profileIconButtons
        );


        profileIconButtons.forEach(
          (button) => {

            if (
              button.dataset.icon ===
              selectedProfileIcon
            ) {

              button.classList.add(
                "active"
              );

            }

          }
        );


        showScreen(
          profileScreen
        );

        finishAppStartup();


        return;

      }


      if (
        !myProfile.coupleId
      ) {

        showCoupleSetupScreen();

        finishAppStartup();


        return;

      }


      coupleId =
        myProfile.coupleId;


      await startCoupleApp();

    }

    catch (error) {

      console.error(
        "초기화 실패:",
        error
      );


      alert(
        "앱 정보를 불러오는 중 문제가 생겼어요."
      );

      showScreen(loginScreen);
      finishAppStartup();

    }

  }
);
// =====================================================
// 커플 앱 시작
// =====================================================

async function startCoupleApp() {

  if (
    !currentUser ||
    !coupleId
  ) {

    return;

  }


  clearSubscriptions();


  updateMonthTitle();


  transactionVisibleCount =
    15;


  await loadCoupleOnce();


  subscribeCouple();

  subscribeExpenses();

  subscribeMonthlySettings();

  subscribeCategories();

  subscribePrivateDetails();

  subscribeAnnualEntries();

  subscribeAnnualSettings();


  showScreen(
    appScreen
  );


  renderApp();

  finishAppStartup();

}


// =====================================================
// 커플 정보 1회 불러오기
// =====================================================

async function loadCoupleOnce() {

  if (
    !coupleId
  ) {

    return;

  }


  const snapshot =
    await getDoc(
      coupleDocRef()
    );


  if (
    !snapshot.exists()
  ) {

    throw new Error(
      "커플 정보를 찾을 수 없습니다."
    );

  }


  currentCouple = {

    id:
      snapshot.id,

    ...snapshot.data()

  };


  await loadPartnerProfileOnce();

}


// =====================================================
// 상대 프로필 1회 불러오기
// =====================================================

async function loadPartnerProfileOnce() {

  const partnerUid =
    getPartnerUid();


  if (
    !partnerUid
  ) {

    partnerProfile =
      null;


    return;

  }


  const snapshot =
    await getDoc(
      userDocRef(
        partnerUid
      )
    );


  if (
    snapshot.exists()
  ) {

    partnerProfile = {

      uid:
        snapshot.id,

      ...snapshot.data()

    };

  }

  else {

    partnerProfile =
      null;

  }

}


// =====================================================
// 커플 정보 실시간 구독
// =====================================================

function subscribeCouple() {

  if (
    !coupleId
  ) {

    return;

  }


  if (
    unsubscribeCouple
  ) {

    unsubscribeCouple();

  }


  unsubscribeCouple =
    onSnapshot(

      coupleDocRef(),

      async (snapshot) => {

        if (
          !snapshot.exists()
        ) {

          return;

        }


        currentCouple = {

          id:
            snapshot.id,

          ...snapshot.data()

        };


        subscribePartnerProfile();


        renderApp();

      },

      (error) => {

        console.error(
          "커플 정보 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 상대 프로필 실시간 구독
// =====================================================

function subscribePartnerProfile() {

  if (
    unsubscribePartnerProfile
  ) {

    unsubscribePartnerProfile();


    unsubscribePartnerProfile =
      null;

  }


  const partnerUid =
    getPartnerUid();


  if (
    !partnerUid
  ) {

    partnerProfile =
      null;


    renderApp();


    return;

  }


  unsubscribePartnerProfile =
    onSnapshot(

      userDocRef(
        partnerUid
      ),

      (snapshot) => {

        if (
          snapshot.exists()
        ) {

          partnerProfile = {

            uid:
              snapshot.id,

            ...snapshot.data()

          };

        }

        else {

          partnerProfile =
            null;

        }


        renderApp();

      },

      (error) => {

        console.error(
          "상대 프로필 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 지출 실시간 구독
// =====================================================

function loadSavedCategories(data) {
  const list = data.categoryOrderVersion >= 1
    ? data.categories
    : initialCategoryOrder(data.categories);
  if (data.categoryOrderVersion >= 2) return list;
  return list.map(item =>
    categoryLabel(item) === "일상" && item.emoji === "🧻"
      ? { ...item, emoji: "🏠" }
      : item
  );
}

function normalizeNecessitiesCategories(categoryList) {

  const seenNames =
    new Set();

  return categoryList.reduce((normalized, category) => {
    const name =
      category.name === "생활비"
        ? "생필품"
        : category.name;

    if (seenNames.has(name)) return normalized;

    seenNames.add(name);

    normalized.push({
      ...category,
      name,
      emoji: category.name === "생활비" ? "🏠" : category.emoji
    });

    return normalized;
  }, []);

}


async function migrateLivingCategoryToNecessities() {

  if (
    necessitiesCategoryMigrationInProgress ||
    !coupleId ||
    !currentUser
  ) {
    return;
  }

  const legacyExpenseRecords =
    expenses.filter(
      (expense) => expense.category === "생활비"
    );

  const legacyAnnualExpenseRecords =
    annualEntries.filter(
      (entry) =>
        entry.type === "expense" &&
        entry.category === "생활비"
    );

  const normalizedCategories =
    normalizeNecessitiesCategories(categories);

  const categoriesNeedMigration =
    JSON.stringify(normalizedCategories) !==
    JSON.stringify(categories);

  if (
    !categoriesNeedMigration &&
    !legacyExpenseRecords.length &&
    !legacyAnnualExpenseRecords.length
  ) {
    return;
  }

  necessitiesCategoryMigrationInProgress =
    true;

  try {
    if (categoriesNeedMigration) {
      categories = normalizedCategories;

      await setDoc(
        categorySettingsDocRef(),
        {
          categories,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }

    const updateInBatches = async (records, collectionRef) => {
      for (let index = 0; index < records.length; index += 450) {
        const batch =
          writeBatch(db);

        records
          .slice(index, index + 450)
          .forEach((record) => {
            batch.update(
              doc(collectionRef(), record.id),
              { category: "생필품" }
            );
          });

        await batch.commit();
      }
    };

    await updateInBatches(
      legacyExpenseRecords,
      expensesCollectionRef
    );

    await updateInBatches(
      legacyAnnualExpenseRecords,
      annualEntriesCollectionRef
    );
  } catch (error) {
    console.error(
      "생활비 카테고리를 생필품으로 바꾸지 못했어요.",
      error
    );
  } finally {
    necessitiesCategoryMigrationInProgress =
      false;
  }

}


function subscribeExpenses() {

  if (
    !coupleId
  ) {

    return;

  }


  if (
    unsubscribeExpenses
  ) {

    unsubscribeExpenses();

  }


  const expenseQuery =
    query(

      expensesCollectionRef(),

      orderBy(
        "createdAt",
        "desc"
      )

    );


  unsubscribeExpenses =
    onSnapshot(

      expenseQuery,

      (snapshot) => {

        expenses =
          snapshot.docs.map(
            (expenseDoc) => ({

              id:
                expenseDoc.id,

              ...expenseDoc.data()

            })
          );


        migrateLivingCategoryToNecessities();


        renderApp();

      },

      (error) => {

        console.error(
          "지출 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 월별 예산 실시간 구독
// =====================================================

function getEmptyMonthlySettings() {

  return {
    sharedBudget: 0,
    groupBudgets: {},
    personalGroupBudgets: {},
    personalBudgets: {}
  };

}


function normalizeMonthlySettings(data = {}) {

  return {
    sharedBudget: Number(data.sharedBudget || 0),
    groupBudgets: data.groupBudgets || {},
    personalGroupBudgets: data.personalGroupBudgets || {},
    personalBudgets: data.personalBudgets || {}
  };

}


async function getPreviousMonthlySettings(monthKey) {

  const previousSettingsQuery =
    query(
      collection(db, "couples", coupleId, "monthlySettings"),
      where(documentId(), "<", monthKey),
      orderBy(documentId(), "desc"),
      limit(1)
    );

  const previousSnapshot =
    await getDocs(previousSettingsQuery);

  if (previousSnapshot.empty) return null;

  const previousDocument =
    previousSnapshot.docs[0];

  if (monthKey !== getMonthKey()) return null;

  return {
    monthKey: previousDocument.id,
    settings: normalizeMonthlySettings(previousDocument.data())
  };

}


async function inheritPreviousMonthlySettings(monthKey) {

  const previous =
    await getPreviousMonthlySettings(monthKey);

  if (!previous) return null;

  // 새 달에 예산을 따로 설정하지 않아도 지난달 기준으로 바로 시작해요.
  await setDoc(
    doc(db, "couples", coupleId, "monthlySettings", monthKey),
    {
      ...previous.settings,
      inheritedFrom: previous.monthKey,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }
  );

  return previous.settings;

}


function subscribeMonthlySettings() {

  if (
    !coupleId
  ) {

    return;

  }


  if (
    unsubscribeMonthlySettings
  ) {

    unsubscribeMonthlySettings();

  }


  unsubscribeMonthlySettings =
    onSnapshot(

      monthlySettingsDocRef(),

      async (snapshot) => {

        const monthKey =
          getMonthKey();

        if (
          snapshot.exists()
        ) {

          monthlySettings =
            normalizeMonthlySettings(
              snapshot.data()
            );

        }

        else {

          try {
            const inheritedSettings =
              await inheritPreviousMonthlySettings(monthKey);

            if (monthKey !== getMonthKey()) return;

            monthlySettings =
              inheritedSettings ||
              getEmptyMonthlySettings();

          } catch (error) {
            console.error("지난달 예산을 불러오지 못했어요.", error);
            monthlySettings =
              getEmptyMonthlySettings();
          }

        }


        renderApp();

      },

      (error) => {

        console.error(
          "월별 예산 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 카테고리 실시간 구독
// =====================================================

function subscribeCategories() {

  if (
    !coupleId
  ) {

    return;

  }


  if (
    unsubscribeCategories
  ) {

    unsubscribeCategories();

  }


  unsubscribeCategories =
    onSnapshot(

      categorySettingsDocRef(),

      (snapshot) => {

        if (
          snapshot.exists()
        ) {

          const data =
            snapshot.data();


          if (
            Array.isArray(
              data.categories
            )
            &&
            data.categories.length
          ) {

            categories = loadSavedCategories(data);

          }

          else {

            categories =
              [...defaultCategories];

          }

        }

        else {

          categories =
            [...defaultCategories];

        }


        migrateLivingCategoryToNecessities();


        renderCategoryOptions();

        renderCategorySettingList();

        renderApp();

      },

      (error) => {

        console.error(
          "카테고리 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 내 비공개 설명 실시간 구독
// =====================================================

function subscribePrivateDetails() {

  if (
    !currentUser
  ) {

    return;

  }


  if (
    unsubscribePrivateDetails
  ) {

    unsubscribePrivateDetails();

  }


  unsubscribePrivateDetails =
    onSnapshot(

      privateDetailsCollectionRef(),

      (snapshot) => {

        privateDetails =
          {};


        snapshot.docs.forEach(
          (detailDoc) => {

            privateDetails[
              detailDoc.id
            ] =
              detailDoc.data()
                .description ||
              "";

          }
        );


        renderApp();

      },

      (error) => {

        console.error(
          "비공개 지출 설명 구독 실패:",
          error
        );

      }

    );

}


// =====================================================
// 개인 연간 자산 실시간 구독
// users/{uid} 아래에만 저장해 상대방에게 공유되지 않습니다.
// =====================================================

function subscribeAnnualEntries() {

  if (
    !currentUser
  ) {

    return;

  }


  if (
    unsubscribeAnnualEntries
  ) {

    unsubscribeAnnualEntries();

  }


  unsubscribeAnnualEntries =
    onSnapshot(
      annualEntriesCollectionRef(),
      (snapshot) => {

        annualEntries =
          snapshot.docs
            .filter(
              (entryDoc) =>
                entryDoc.data().recordKind ===
                "annual-entry"
            )
            .map(
              (entryDoc) => ({

                id: entryDoc.id,

                ...entryDoc.data()

              })
            );


        migrateLivingCategoryToNecessities();


        renderAnnualScreen();

      },
      (error) => {

        console.error(
          "연간 기록 구독 실패:",
          error
        );

      }
    );

}


function subscribeAnnualSettings() {

  if (
    !currentUser
  ) {

    return;

  }


  if (
    unsubscribeAnnualSettings
  ) {

    unsubscribeAnnualSettings();

  }


  unsubscribeAnnualSettings =
    onSnapshot(
      annualSettingsDocRef(),
      (snapshot) => {

        annualSettings = {

          startAsset:
            Number(
              snapshot.data()?.startAsset || 0
            ),

          assets:
            Array.isArray(
              snapshot.data()?.assets
            )
              ? snapshot.data().assets
              : [],

          annualBudgets:
            snapshot.data()?.annualBudgets || {}

        };


        renderAnnualScreen();

      },
      (error) => {

        console.error(
          "연초 자산 구독 실패:",
          error
        );

      }
    );

}


// =====================================================
// 월 변경
// =====================================================

function renderMonthPicker() {

  if (!monthPicker) {

    return;

  }


  const startYear =
    monthPickerSelectedYear - 8;


  const endYear =
    monthPickerSelectedYear + 8;


  monthPickerYearSelect.innerHTML =
    Array.from(
      { length: endYear - startYear + 1 },
      (_, index) => {

        const year =
          startYear + index;


        return `<option value="${year}">${year}년</option>`;

      }
    ).join("");


  monthPickerYearSelect.value =
    String(monthPickerSelectedYear);
  monthPickerMonthSelect.value =
    String(selectedMonth);

}


function closeMonthPicker() {

  if (!monthPicker) {

    return;

  }


  monthPicker.hidden = true;
  currentMonthTitle?.setAttribute("aria-expanded", "false");

}


function refreshSelectedMonth() {

  transactionVisibleCount =
    15;


  updateMonthTitle();
  subscribeMonthlySettings();
  renderApp();

}


function changeMonth(
  amount
) {

  selectedMonth +=
    amount;


  if (
    selectedMonth <=
    0
  ) {

    selectedMonth =
      12;


    selectedYear -=
      1;

  }

  else if (
    selectedMonth >=
    13
  ) {

    selectedMonth =
      1;


    selectedYear +=
      1;

  }


  refreshSelectedMonth();

}


prevMonthBtn.addEventListener(
  "click",
  () => {

    changeMonth(
      -1
    );

  }
);


nextMonthBtn.addEventListener(
  "click",
  () => {

    changeMonth(
      1
    );

  }
);


currentMonthTitle?.addEventListener("click", () => {

  const willOpen =
    monthPicker.hidden;


  if (!willOpen) {

    closeMonthPicker();
    return;

  }


  monthPickerSelectedYear =
    selectedYear;
  renderMonthPicker();
  monthPicker.hidden = false;
  currentMonthTitle.setAttribute("aria-expanded", "true");

});


monthPickerApplyBtn?.addEventListener("click", () => {

  selectedYear =
    Number(monthPickerYearSelect.value);
  selectedMonth =
    Number(monthPickerMonthSelect.value);
  closeMonthPicker();
  refreshSelectedMonth();

});


document.addEventListener("click", (event) => {

  if (
    !monthPicker?.hidden &&
    !event.target.closest(".month-selector")
  ) {

    closeMonthPicker();

  }

});


// =====================================================
// 거래내역 정렬
// =====================================================

if (
  transactionSort
) {

  transactionSort.addEventListener(
    "change",
    () => {

      transactionVisibleCount =
        15;


      renderTransactions();

    }
  );

}


// =====================================================
// 거래내역 더보기
// =====================================================

if (
  transactionMoreBtn
) {

  transactionMoreBtn.addEventListener(
    "click",
    () => {

      transactionVisibleCount +=
        15;


      renderTransactions();

    }
  );

}


// =====================================================
// 맨 위로 버튼
// =====================================================

function updateScrollTopButton() {

  if (!scrollTopBtn) return;

  const isAppMonthlyScreen =
    (isNativeApp || isAppPreview) &&
    appScreen &&
    !appScreen.hidden;

  const shouldShow =
    isAppMonthlyScreen ||
    (
      !isNativeApp &&
      !isAppPreview &&
      window.scrollY > 500
    );

  scrollTopBtn.classList.toggle(
    "show",
    shouldShow
  );

}


if (
  scrollTopBtn
) {

  if (isNativeApp || isAppPreview) {
    scrollTopBtn.textContent = "+";
    scrollTopBtn.setAttribute("aria-label", "지출 추가");
  }


  window.addEventListener(
    "scroll",
    updateScrollTopButton,
    {
      passive:
        true
    }
  );


  scrollTopBtn.addEventListener(
    "click",
    () => {

      if (isNativeApp || isAppPreview) {
        prepareExpenseModal();
        return;
      }

      window.scrollTo({

        top:
          0,

        behavior:
          "smooth"

      });

    }
  );


  updateScrollTopButton();

}


// =====================================================
// 지출 카테고리 선택지
// =====================================================

function renderCategoryOptions() {

  if (
    !categoryInput
  ) {

    return;

  }


  const currentValue =
    categoryInput.value;


  categoryInput.innerHTML =
    "";


  categories.forEach(
    (category) => {

      const option =
        document.createElement(
          "option"
        );


      option.value =
        category.name;


      option.textContent =
        `${category.emoji} ${categoryLabel(category)}`;


      categoryInput.appendChild(
        option
      );

    }
  );


  if (
    categories.some(
      (category) =>
        category.name ===
        currentValue
    )
  ) {

    categoryInput.value =
      currentValue;

  }

}


// =====================================================
// 지출 타입 선택
// =====================================================

function getSelectedExpenseType() {

  const activeButton =
    [...typeButtons].find(
      (button) =>
        button.classList.contains(
          "active"
        )
    );


  return (
    activeButton?.dataset.type ||
    "together"
  );

}


function setSelectedExpenseType(
  type
) {

  typeButtons.forEach(
    (button) => {

      const active =
        button.dataset.type ===
        type;


      button.classList.toggle(
        "active",
        active
      );

    }
  );


  updatePrivacyVisibility();

}


// =====================================================
// 결제자 선택
// =====================================================

function getSelectedPayerUid() {

  const activeButton =
    [...payerButtons].find(
      (button) =>
        button.classList.contains(
          "active"
        )
    );


  return (
    activeButton?.dataset.uid

    ||

    currentUser?.uid

    ||

    ""
  );

}


function setSelectedPayer(
  uid
) {

  payerButtons.forEach(
    (button) => {

      button.classList.toggle(

        "active",

        button.dataset.uid ===
          uid

      );

    }
  );

}


// =====================================================
// 비공개 설정 표시
// =====================================================

function updatePrivacyVisibility() {

  if (
    !privateExpenseGroup
  ) {

    return;

  }


  const type =
    getSelectedExpenseType();

  const isLivingExpense =
    expenseGroupInput?.value === "living";


  privateExpenseGroup.hidden =
    !isLivingExpense ||
    type !== "alone";


  if (
    privateExpenseGroup.hidden
    &&
    privateExpenseToggle
  ) {

    privateExpenseToggle.checked =
      false;

  }

}


// =====================================================
// 타입 버튼 이벤트
// =====================================================

typeButtons.forEach(
  (button) => {

    button.addEventListener(
      "click",
      () => {

        setSelectedExpenseType(
          button.dataset.type
        );

      }
    );

  }
);


// =====================================================
// 결제자 버튼 이벤트
// =====================================================

payerButtons.forEach(
  (button) => {

    button.addEventListener(
      "click",
      () => {

        setSelectedPayer(
          button.dataset.uid
        );

      }
    );

  }
);


// =====================================================
// 새 지출 모달
// =====================================================

function prepareExpenseModal() {

  editingExpenseId =
    null;

  editingLegacyAnnualExpenseId =
    null;


  expenseModalTitle.textContent =
    "지출 추가";


  dateInput.value =
    getRecentExpenseDate() || getTodayDate();


  amountInput.value =
    "";


  descriptionInput.value =
    "";


  if (
    privateExpenseToggle
  ) {

    privateExpenseToggle.checked =
      false;

  }


  setSelectedExpenseType(
    "together"
  );


  renderCategoryOptions();


  if (
    expenseGroupInput
  ) {

    expenseGroupInput.value =
      "living";

  }


  updateExpenseFormForGroup();


  if (
    categories.length
  ) {

    categoryInput.value =
      categories[0].name;

  }


  setSelectedPayer(
    currentUser.uid
  );


  saveExpenseBtn.textContent =
    "저장하기";


  expenseModal.classList.add(
    "show"
  );


  // 새 지출은 생활비가 기본값인 지출구분부터 확인할 수 있게 한다.
  expenseGroupInput?.focus();

}


addExpenseBtn.addEventListener(
  "click",
  prepareExpenseModal
);


expenseGroupInput?.addEventListener(
  "change",
  updateExpenseFormForGroup
);


// =====================================================
// 지출 모달 닫기
// =====================================================

closeModalBtn.addEventListener(
  "click",
  () => {

    expenseModal.classList.remove(
      "show"
    );


    editingExpenseId =
      null;

    editingLegacyAnnualExpenseId =
      null;

  }
);


// =====================================================
// 지출 수정 모달 열기
// =====================================================

function openEditExpense(
  expenseId
) {

  const sharedExpense =
    expenses.find(
      (item) =>
        item.id === expenseId
    );

  const legacyExpense =
    annualEntries.find(
      (item) =>
        item.id === expenseId &&
        item.type === "expense"
    );

  const expense =
    sharedExpense || legacyExpense;


  if (
    !expense
  ) {

    alert(
      "지출 정보를 찾을 수 없어요."
    );


    return;

  }


  if (
    sharedExpense &&
    isLivingExpenseGroup(
      getExpenseGroup(expense)
    ) &&
    !canCurrentUserManageExpense(
      expense
    )
  ) {

    alert(
      "본인이 등록한 지출만 수정할 수 있어요."
    );


    return;

  }


  editingExpenseId =
    sharedExpense ? expense.id : null;

  editingLegacyAnnualExpenseId =
    legacyExpense ? expense.id : null;


  expenseModalTitle.textContent =
    "지출 수정";


  dateInput.value =
    expense.date ||
    getDefaultDate();


  amountInput.value =
    formatMoneyInput(
      expense.amount
    );


  setSelectedExpenseType(
    expense.type ||
    "together"
  );


  renderCategoryOptions();


  if (
    expenseGroupInput
  ) {

    expenseGroupInput.value =
      getExpenseGroup(
        expense
      );

  }


  updateExpenseFormForGroup();


  categoryInput.value =
    expense.category

    ||

    categories[0]?.name

    ||

    "";


  descriptionInput.value =
    getPublicDescription(
      expense
    );


  if (
    privateExpenseToggle
  ) {

    privateExpenseToggle.checked =
      Boolean(
        expense.isPrivate
      );

  }


  setSelectedPayer(
    expense.payerUid ||
    currentUser.uid
  );


  saveExpenseBtn.textContent =
    "수정하기";


  expenseModal.classList.add(
    "show"
  );

}


// =====================================================
// 지출 저장
// =====================================================

async function saveExpense() {

  if (
    !currentUser ||
    !coupleId
  ) {

    return;

  }


  const date =
    dateInput.value;


  const amount =
    parseMoney(
      amountInput.value
    );


  const type =
    getSelectedExpenseType();


  const expenseGroup =
    expenseGroupInput?.value ||
    "living";


  const category =
    isLivingExpenseGroup(expenseGroup)
      ? categoryInput.value
      : "";


  const description =
    descriptionInput
      .value
      .trim();


  const payerUid =
    getSelectedPayerUid();


  const isPrivate =
    type ===
      "alone"
    &&
    Boolean(
      privateExpenseToggle?.checked
    );


  if (
    !date
  ) {

    alert(
      "날짜를 선택해주세요."
    );


    return;

  }


  if (
    !amount ||
    amount <= 0
  ) {

    alert(
      "금액을 입력해주세요."
    );


    amountInput.focus();


    return;

  }


  if (
    isLivingExpenseGroup(expenseGroup) &&
    !category
  ) {

    alert(
      "카테고리를 선택해주세요."
    );


    return;

  }


  if (
    !isLivingExpenseGroup(expenseGroup) &&
    !description
  ) {

    alert(
      "품목을 입력해주세요."
    );

    descriptionInput.focus();

    return;

  }


  if (
    !payerUid
  ) {

    alert(
      "결제자를 선택해주세요."
    );


    return;

  }


  const monthKey =
    date.slice(
      0,
      7
    );


  const wasEditing =
    Boolean(
      editingExpenseId ||
      editingLegacyAnnualExpenseId
    );


  try {

    saveExpenseBtn.disabled =
      true;


    saveExpenseBtn.textContent =
      wasEditing
        ? "수정 중..."
        : "저장 중...";


    // =================================================
    // 기존 지출 수정
    // =================================================

    if (editingLegacyAnnualExpenseId) {

      await updateDoc(
        doc(
          annualEntriesCollectionRef(),
          editingLegacyAnnualExpenseId
        ),
        {
          date,
          year: Number(date.slice(0, 4)),
          type: "expense",
          expenseGroup,
          category,
          amount,
          description,
          payerUid,
          updatedAt: serverTimestamp()
        }
      );

    }

    else if (
      editingExpenseId
    ) {

      const oldExpense =
        expenses.find(
          (item) =>
            item.id ===
            editingExpenseId
        );


      if (
        !oldExpense
      ) {

        alert(
          "수정할 지출을 찾을 수 없어요."
        );


        return;

      }


      if (
        isLivingExpenseGroup(
          getExpenseGroup(oldExpense)
        ) &&
        !canCurrentUserManageExpense(
          oldExpense
        )
      ) {

        alert(
          "본인이 등록한 지출만 수정할 수 있어요."
        );


        return;

      }


      const expenseRef =
        doc(
          db,
          "couples",
          coupleId,
          "expenses",
          editingExpenseId
        );


      await updateDoc(
        expenseRef,
        {

          date,

          monthKey,

          amount,

          type,

          category,

          expenseGroup,

          payerUid,

          isPrivate,

          description:
            isPrivate
              ? ""
              : description,

          updatedAt:
            serverTimestamp()

        }
      );


      if (
        isPrivate
      ) {

        await setDoc(
          privateDetailDocRef(
            editingExpenseId
          ),
          {

            description,

            updatedAt:
              serverTimestamp()

          },
          {
            merge:
              true
          }
        );

      }

      else {

        try {

          await deleteDoc(
            privateDetailDocRef(
              editingExpenseId
            )
          );

        }

        catch (error) {

          console.warn(
            "비공개 설명 정리 생략:",
            error
          );

        }

      }

    }


    // =================================================
    // 새 지출 등록
    // =================================================

    else {

      const newExpenseRef =
        doc(
          expensesCollectionRef()
        );


      await setDoc(
        newExpenseRef,
        {

          date,

          monthKey,

          amount,

          type,

          category,

          expenseGroup,

          payerUid,

          createdByUid:
            currentUser.uid,

          isPrivate,

          description:
            isPrivate
              ? ""
              : description,

          createdAt:
            serverTimestamp(),

          updatedAt:
            serverTimestamp()

        }
      );


      if (
        isPrivate
      ) {

        await setDoc(
          privateDetailDocRef(
            newExpenseRef.id
          ),
          {

            description,

            createdAt:
              serverTimestamp(),

            updatedAt:
              serverTimestamp()

          }
        );

      }

    }


    if (!wasEditing) {

      rememberRecentExpenseDate(date);

    }


    expenseModal.classList.remove(
      "show"
    );


    editingExpenseId =
      null;

    editingLegacyAnnualExpenseId =
      null;


    transactionVisibleCount =
      15;

  }

  catch (error) {

    console.error(
      "지출 저장 실패:",
      error
    );


    alert(
      "지출을 저장하지 못했어요."
    );

  }

  finally {

    saveExpenseBtn.disabled =
      false;


    saveExpenseBtn.textContent =
      wasEditing
        ? "수정하기"
        : "저장하기";

  }

}


saveExpenseBtn.addEventListener(
  "click",
  saveExpense
);


// =====================================================
// 지출 삭제
// =====================================================

async function deleteExpense(
  expenseId
) {

  const expense =
    expenses.find(
      (item) =>
        item.id ===
        expenseId
    );


  if (
    !expense
  ) {

    alert(
      "삭제할 지출을 찾을 수 없어요."
    );


    return;

  }


  if (
    !canCurrentUserManageExpense(
      expense
    )
  ) {

    alert(
      "본인이 등록한 지출만 삭제할 수 있어요."
    );


    return;

  }


  const confirmed =
    await showDeleteConfirmation(
      `${formatWon(expense.amount)} 지출을 삭제할까요?`
    );


  if (
    !confirmed
  ) {

    return;

  }


  try {

    await deleteDoc(
      doc(
        db,
        "couples",
        coupleId,
        "expenses",
        expenseId
      )
    );


    try {

      await deleteDoc(
        privateDetailDocRef(
          expenseId
        )
      );

    }

    catch (error) {

      console.warn(
        "비공개 설명 삭제 생략:",
        error
      );

    }


    transactionVisibleCount =
      15;

  }

  catch (error) {

    console.error(
      "지출 삭제 실패:",
      error
    );


    alert(
      "지출을 삭제하지 못했어요."
    );

  }

}


// =====================================================
// 금액 입력 콤마
// =====================================================

// 잠금 PIN을 제외한 숫자 입력칸은 모두 금액으로 사용하므로,
// 새 입력칸이 추가되어도 입력하는 즉시 천 단위 쉼표를 표시해요.
document
  .querySelectorAll(
    'input[inputmode="numeric"]:not(#app-lock-pin-input)'
  )
  .forEach(
    attachMoneyFormatter
  );


// =====================================================
// 모달 바깥 클릭 시 닫기
// =====================================================

[
  expenseModal,
  budgetModal,
  categoryModal,
  settingsModal,
  groupExpenseDetailModal,
  annualEntryModal,
  monthlyIncomeHistoryModal,
  annualGoalModal,
  assetDetailModal,
  themeHelpModal,
  weddingRecordModal
]
  .filter(
    Boolean
  )
  .forEach(
    (modal) => {

      modal.addEventListener(
        "click",
        (event) => {

          if (
            event.target ===
            modal
          ) {

            modal.classList.remove(
              "show"
            );


            if (
              modal ===
              expenseModal
            ) {

              editingExpenseId =
                null;

            }

            if (
              modal ===
              annualEntryModal
            ) {

              editingAnnualEntryId =
                null;

            }

            if (
              modal ===
              weddingRecordModal
            ) {

              editingWeddingRecordId =
                null;

            }

            if (
              modal ===
              groupExpenseDetailModal
            ) {

              openedExpenseGroupDetail =
                null;

              setGroupDetailScrollLock(false);

            }

          }

        }
      );

    }
  );


// =====================================================
// ESC로 모달 닫기
// =====================================================

document.addEventListener(
  "keydown",
  (event) => {

    if (
      event.key !==
      "Escape"
    ) {

      return;

    }


    closeAllModals();


    editingExpenseId =
      null;

  }
);
// =====================================================
// 메인 화면 렌더링
// =====================================================

function renderApp() {

  if (
    !currentUser ||
    !myProfile
  ) {

    return;

  }


  updateMonthTitle();


  // 공동·각자 생활비 다음에 개인 지출현황이 오도록 항상 위치를 맞춥니다.
  personalOverviewSection?.after(
    monthlyGroupsSection
  );


  const monthlyExpenses =
    getCurrentMonthExpenses();


  // ===================================================
  // 프로필
  // ===================================================

  renderProfileCards();

  renderPayerButtons();


  // ===================================================
  // 같이 사용한 지출
  // ===================================================

  const togetherExpenses =
    monthlyExpenses.filter(
      (expense) =>
        expense.type ===
        "together" &&
        getExpenseGroup(expense) ===
        "living"
    );


  const sharedUsed =
    togetherExpenses.reduce(
      (
        sum,
        expense
      ) =>
        sum +
        Number(
          expense.amount ||
          0
        ),
      0
    );


  const sharedBudget =
    Number(
      monthlySettings
        .sharedBudget ||
      0
    );


  const sharedPercent =
    getUsagePercent(
      sharedUsed,
      sharedBudget
    );


  // ===================================================
  // 공동 예산
  // ===================================================

  if (
    sharedUsedAmount
  ) {

    sharedUsedAmount.textContent =
      formatWon(
        sharedUsed
      );

  }


  if (
    sharedBudgetAmount
  ) {

    sharedBudgetAmount.textContent =
      formatWon(
        sharedBudget
      );

  }


  if (
    sharedBudgetPercent
  ) {

    sharedBudgetPercent.textContent =
      sharedBudget > 0
        ? `${sharedPercent}%`
        : "0%";

  }


  if (
    sharedRemainingAmount
  ) {

    sharedRemainingAmount.textContent =
      formatWon(
        Math.max(
          sharedBudget -
          sharedUsed,
          0
        )
      );

  }


  setProgress(
    sharedBudgetProgress,
    sharedPercent
  );


  renderMonthBudgetProgress(
    sharedUsed,
    sharedBudget
  );


  renderMonthlyGroups(
    monthlyExpenses
  );

  if (openedExpenseGroupDetail) {
    openGroupExpenseDetail(openedExpenseGroupDetail);
  }


  // ===================================================
  // 개인 생활비 카드
  // ===================================================

  renderPersonalBudgetCards(
    monthlyExpenses
  );


  // ===================================================
  // 공동 카테고리 비율
  // ===================================================

  renderCategoryRatios(
    sharedCategoryList,
    togetherExpenses
  );


  // ===================================================
  // 최근 거래내역
  // ===================================================

  renderTransactions();

  renderMonthlyIncomeList();


  // ===================================================
  // 달력
  // ===================================================

  renderExpenseCalendar(
    monthlyExpenses
  );


  // ===================================================
  // 개인 상세화면 열려 있으면 실시간 갱신
  // ===================================================

  if (
    detailUserUid &&
    personDetailScreen &&
    !personDetailScreen.hidden
  ) {

    renderPersonDetail();

  }


  renderAnnualScreen();

  renderWeddingScreen();

}


function renderMonthlyGroups(
  monthlyExpenses
) {

  if (
    !monthlyGroupList
  ) {

    return;

  }


  monthlyGroupList.innerHTML =
    monthlyGroups.map(
      (group) => {

        const groupExpenses =
          getGroupExpensesForCurrentMonth(
            group.key
          );


        const isMyOnly =
          getMonthlyGroupMyOnly(group.key);


        const visibleExpenses =
          isMyOnly
            ? groupExpenses.filter(
                (expense) =>
                  expense.payerUid === currentUser?.uid
              )
            : groupExpenses;


        const used =
          visibleExpenses
            .reduce(
              (sum, expense) =>
                sum + Number(expense.amount || 0),
              0
            );


        const myUsed =
          groupExpenses
            .filter(
              (expense) =>
                expense.payerUid === currentUser?.uid
            )
            .reduce(
              (sum, expense) =>
                sum + Number(expense.amount || 0),
              0
            );


        const partnerUsed =
          groupExpenses
            .filter(
              (expense) =>
                expense.payerUid &&
                expense.payerUid !== currentUser?.uid
            )
            .reduce(
              (sum, expense) =>
                sum + Number(expense.amount || 0),
              0
            );


        const myBudget =
          getPersonalGroupBudget(
            currentUser?.uid,
            group.key
          );

        const myPercent =
          getUsagePercent(myUsed, myBudget);


        const myName =
          getProfileDisplayName(myProfile, "나");

        const partnerName =
          getProfileDisplayName(partnerProfile, "상대방");


        return `
          <article class="monthly-group-card">
            <div class="monthly-group-heading">
              <span class="monthly-group-label">${group.emoji} ${group.label}<button type="button" class="theme-help-btn" data-help="${group.help}" data-title="${group.label}" data-icon="${group.emoji}" aria-label="${group.label} 설명">?</button></span>
              <label class="monthly-group-my-only-toggle" title="${group.label} 내 지출만 보기">
                <span>내 지출만</span>
                <input type="checkbox" class="monthly-group-my-only-input" data-group="${group.key}" ${isMyOnly ? "checked" : ""} aria-label="${group.label} 내 지출만 보기">
                <i aria-hidden="true"></i>
              </label>
            </div>
            <strong>${formatWon(used)}</strong>
            ${isMyOnly ? `
              <p class="monthly-group-filter-note">내 지출만 표시 중</p>
            ` : `
              <div class="monthly-group-person-amounts">
                <span class="current-user-amount">${escapeHtml(myName)} <b>${formatWon(myUsed)}</b></span>
                <span class="partner-user-amount">${escapeHtml(partnerName)} <b>${formatWon(partnerUsed)}</b></span>
              </div>
            `}
            <div class="monthly-group-my-budget">
              <div class="progress-track"><div class="progress-bar" style="width:${myBudget ? Math.min(myPercent, 100) : 0}%"></div></div>
              <span>${formatWon(myUsed)} / ${myBudget ? formatWon(myBudget) : "예산 미설정"}${myBudget ? ` · ${myPercent}%` : ""}</span>
            </div>
            <button type="button" class="detail-btn monthly-group-detail-btn" data-group="${group.key}">상세보기</button>
          </article>
        `;

      }
    ).join("");

}


monthlyGroupList?.addEventListener(
  "click",
  (event) => {

    const detailButton =
      event.target.closest(
        ".monthly-group-detail-btn"
      );

    if (detailButton) {
      openGroupExpenseDetail(detailButton.dataset.group);
      return;
    }

    const helpButton =
      event.target.closest(
        ".theme-help-btn"
      );


    if (helpButton) {

      themeHelpIcon.textContent =
        helpButton.dataset.icon;
      themeHelpTitle.textContent =
        helpButton.dataset.title;
      themeHelpText.textContent =
        helpButton.dataset.help;
      themeHelpModal.classList.add("show");

    }

  }
);


monthlyGroupList?.addEventListener("change", (event) => {

  const toggle =
    event.target.closest(".monthly-group-my-only-input");

  if (!toggle) return;

  setMonthlyGroupMyOnly(
    toggle.dataset.group,
    toggle.checked
  );

  renderMonthlyGroups();

  if (openedExpenseGroupDetail === toggle.dataset.group) {
    openGroupExpenseDetail(toggle.dataset.group);
  }

});


closeGroupExpenseDetailModalBtn?.addEventListener(
  "click",
  () => {
    openedExpenseGroupDetail = null;
    setGroupDetailScrollLock(false);
    groupExpenseDetailModal?.classList.remove("show");
  }
);


groupExpenseDetailList?.addEventListener(
  "click",
  async (event) => {

    const editButton =
      event.target.closest(".edit-group-expense-btn");

    if (editButton) {
      openedExpenseGroupDetail = null;
      setGroupDetailScrollLock(false);
      groupExpenseDetailModal?.classList.remove("show");
      openEditExpense(editButton.dataset.id);
      return;
    }

    const deleteButton =
      event.target.closest(".delete-group-expense-btn");

    if (!deleteButton) {
      return;
    }

    const confirmed =
      await showDeleteConfirmation("이 지출을 삭제할까요?");

    if (!confirmed) {
      return;
    }

    try {
      const collectionRef =
        deleteButton.dataset.legacy === "true"
          ? annualEntriesCollectionRef()
          : expensesCollectionRef();

      await deleteDoc(
        doc(collectionRef, deleteButton.dataset.id)
      );
    }

    catch (error) {
      console.error("지출 삭제 실패:", error);
      alert("지출을 삭제하지 못했어요.");
    }
  }
);


function closeThemeHelpModal() {

  themeHelpModal?.classList.remove("show");

}


closeThemeHelpModalBtn?.addEventListener("click", closeThemeHelpModal);


// =====================================================
// 프로필 카드
// =====================================================

function renderProfileCards() {

  if (
    myIcon
  ) {

    myIcon.textContent =
      myProfile?.icon ||
      "🩷";

  }


  if (
    myNickname
  ) {

    myNickname.textContent =
      myProfile?.nickname ||
      "나";

  }


  if (
    partnerIcon
  ) {

    partnerIcon.textContent =
      partnerProfile?.icon ||
      "💜";

  }


  if (
    partnerNickname
  ) {

    partnerNickname.textContent =
      partnerProfile?.nickname ||
      "상대방";

  }

}


// =====================================================
// 지출 입력 결제자 표시
// =====================================================

function renderPayerButtons() {

  if (
    !currentUser ||
    !myProfile
  ) {

    return;

  }


  payerButtons.forEach(
    (button) => {

      const role =
        button.dataset.payerRole;


      if (
        role ===
        "me"
      ) {

        button.dataset.uid =
          currentUser.uid;

      }


      else if (
        role ===
        "partner"
      ) {

        button.dataset.uid =
          partnerProfile?.uid ||
          "";

      }

    }
  );


  if (
    payerMeIcon
  ) {

    payerMeIcon.textContent =
      myProfile.icon ||
      "🩷";

  }


  if (
    payerMeName
  ) {

    payerMeName.textContent =
      myProfile.nickname ||
      "나";

  }


  if (
    payerPartnerIcon
  ) {

    payerPartnerIcon.textContent =
      partnerProfile?.icon ||
      "💜";

  }


  if (
    payerPartnerName
  ) {

    payerPartnerName.textContent =
      partnerProfile?.nickname ||
      "상대방";

  }

}


// =====================================================
// 개인 생활비 카드
// =====================================================

function renderPersonalBudgetCards(
  monthlyExpenses
) {

  if (
    !currentUser
  ) {

    return;

  }


  const myUid =
    currentUser.uid;


  const partnerUid =
    partnerProfile?.uid ||
    null;


  // ===================================================
  // 내가 결제한 전체 지출
  // ===================================================

  const myUsed =
    monthlyExpenses
      .filter(
        (expense) =>
          expense.payerUid ===
          myUid
      )
      .reduce(
        (
          sum,
          expense
        ) =>
          sum +
          Number(
            expense.amount ||
            0
          ),
        0
      );


  // ===================================================
  // 상대가 결제한 전체 지출
  // ===================================================

  const partnerUsed =
    partnerUid

      ? monthlyExpenses
          .filter(
            (expense) =>
              expense.payerUid ===
              partnerUid
          )
          .reduce(
            (
              sum,
              expense
            ) =>
              sum +
              Number(
                expense.amount ||
                0
              ),
            0
          )

      : 0;


  const personalBudgets =
    monthlySettings
      .personalBudgets ||
    {};


  const myBudget =
    Number(
      personalBudgets[
        myUid
      ] ||
      0
    );


  const partnerBudget =
    partnerUid

      ? Number(
          personalBudgets[
            partnerUid
          ] ||
          0
        )

      : 0;


  const myPercent =
    getUsagePercent(
      myUsed,
      myBudget
    );


  const partnerPercent =
    getUsagePercent(
      partnerUsed,
      partnerBudget
    );


  // ===================================================
  // 내 카드
  // ===================================================

  if (
    myUsedAmount
  ) {

    myUsedAmount.textContent =
      formatWon(
        myUsed
      );

  }


  if (
    myBudgetAmount
  ) {

    myBudgetAmount.textContent =
      formatWon(
        myBudget
      );

  }


  if (
    myBudgetPercent
  ) {

    myBudgetPercent.textContent =
      myBudget > 0
        ? `${myPercent}%`
        : "0%";

  }


  if (
    myRemainingAmount
  ) {

    myRemainingAmount.textContent =
      formatWon(
        Math.max(
          myBudget -
          myUsed,
          0
        )
      );

  }


  setProgress(
    myBudgetProgress,
    myPercent
  );


  // ===================================================
  // 상대 카드
  // ===================================================

  if (
    partnerUsedAmount
  ) {

    partnerUsedAmount.textContent =
      formatWon(
        partnerUsed
      );

  }


  if (
    partnerBudgetAmount
  ) {

    partnerBudgetAmount.textContent =
      formatWon(
        partnerBudget
      );

  }


  if (
    partnerBudgetPercent
  ) {

    partnerBudgetPercent.textContent =
      partnerBudget > 0
        ? `${partnerPercent}%`
        : "0%";

  }


  if (
    partnerRemainingAmount
  ) {

    partnerRemainingAmount.textContent =
      formatWon(
        Math.max(
          partnerBudget -
          partnerUsed,
          0
        )
      );

  }


  setProgress(
    partnerBudgetProgress,
    partnerPercent
  );

}


function getGroupExpensesForCurrentMonth(groupKey) {

  const monthKey =
    getMonthKey();


  const sharedExpenses =
    expenses.filter(
      (expense) =>
        expense.monthKey === monthKey &&
        getExpenseGroup(expense) === groupKey
    );


  // 이전 버전에서 저장한 생활비 외 지출도 상세보기와 합계에 남겨둡니다.
  const legacyEntries =
    annualEntries
      .filter(
        (entry) =>
          entry.type === "expense" &&
          entry.expenseGroup === groupKey &&
          String(entry.date || "").startsWith(monthKey)
      )
      .map(
        (entry) => ({
          ...entry,
          payerUid: entry.payerUid || currentUser?.uid,
          isLegacyEntry: true
        })
      );


  return [
    ...sharedExpenses,
    ...legacyEntries
  ];

}


function openGroupExpenseDetail(groupKey) {

  const group =
    monthlyGroups.find(
      (item) => item.key === groupKey
    );

  if (!group || !groupExpenseDetailModal) {
    return;
  }

  openedExpenseGroupDetail = groupKey;

  const isMyOnly =
    getMonthlyGroupMyOnly(groupKey);

  const records =
    sortExpenseList(
      getGroupExpensesForCurrentMonth(groupKey)
        .filter(
          (record) =>
            !isMyOnly ||
            record.payerUid === currentUser?.uid
        ),
      "date-desc"
    );

  const total =
    records.reduce(
      (sum, record) => sum + Number(record.amount || 0),
      0
    );

  groupExpenseDetailTitle.textContent =
    `${group.emoji} ${group.label} 상세보기`;
  groupExpenseDetailPeriod.textContent =
    `${selectedYear}년 ${selectedMonth}월`;
  groupExpenseDetailTotal.textContent =
    `${isMyOnly ? "내 지출" : "총 지출"} ${formatWon(total)}`;

  groupExpenseDetailList.innerHTML =
    records.length
      ? records.map((record) => {
          const payer =
            getProfileByUid(record.payerUid);
          const payerName =
            getProfileDisplayName(payer, "기록한 사람");
          const isMyExpense =
            record.payerUid === currentUser?.uid;
          const payerIcon =
            payer?.icon || (isMyExpense ? "🩷" : "💙");
          const itemName =
            getPublicDescription(record) || "품목 미입력";

          // 생활비 외 지출은 두 사람이 함께 관리하는 공용 기록이에요.
          const canManage = true;

          return `
            <article class="transaction-item group-expense-detail-item">
              <div class="transaction-info">
                <h3>${escapeHtml(itemName)}</h3>
                <p class="transaction-meta">
                  <span class="transaction-date-category">${escapeHtml(record.date || "")}</span>
                  <span class="expense-payer-chip"><span class="expense-payer-icon">${escapeHtml(payerIcon)}</span><strong>${escapeHtml(payerName)}</strong></span>
                </p>
              </div>
              <div class="transaction-right">
                <strong class="transaction-amount">-${formatWon(record.amount)}</strong>
                ${canManage ? `
                  <div class="transaction-actions">
                    <button type="button" class="edit-group-expense-btn" data-id="${escapeHtml(record.id)}">수정</button>
                    <button type="button" class="delete-group-expense-btn" data-id="${escapeHtml(record.id)}" data-legacy="${record.isLegacyEntry ? "true" : "false"}">삭제</button>
                  </div>
                ` : ""}
              </div>
            </article>
          `;
        }).join("")
      : `<div class="empty-message">이번 달에 등록한 ${isMyOnly ? "내 " : ""}${group.label} 내역이 없어요.</div>`;

  groupExpenseDetailModal.classList.add("show");
  setGroupDetailScrollLock(true);

}


// =====================================================
// 한 달 진행률 + 남은 예산
// =====================================================

function renderMonthBudgetProgress(
  used,
  budget
) {

  const monthProgress =
    getMonthProgress();


  if (
    monthProgressPercent
  ) {

    monthProgressPercent.textContent =
      `${monthProgress}%`;

  }


  if (
    monthProgressBar
  ) {

    monthProgressBar.style.width =
      `${Math.min(
        Math.max(
          monthProgress,
          0
        ),
        100
      )}%`;

  }


  if (
    !monthBudgetStatus
  ) {

    return;

  }


  const now =
    new Date();


  const selectedStart =
    new Date(
      selectedYear,
      selectedMonth - 1,
      1
    );


  const currentStart =
    new Date(
      now.getFullYear(),
      now.getMonth(),
      1
    );


  // ===================================================
  // 과거 달
  // ===================================================

  if (
    selectedStart <
    currentStart
  ) {

    if (
      budget > 0
    ) {

      const usedPercent =
        getUsagePercent(
          used,
          budget
        );


      monthBudgetStatus.textContent =
        `마감된 달이에요 · 예산 ${usedPercent}% 사용`;

    }

    else {

      monthBudgetStatus.textContent =
        "마감된 달이에요 · 설정된 공동예산이 없어요.";

    }


    return;

  }


  // ===================================================
  // 미래 달
  // ===================================================

  if (
    selectedStart >
    currentStart
  ) {

    if (
      budget > 0
    ) {

      monthBudgetStatus.textContent =
        `아직 시작 전이에요 · 예산 ${formatWon(budget)} 준비`;

    }

    else {

      monthBudgetStatus.textContent =
        "아직 시작 전이에요 · 공동예산이 아직 설정되지 않았어요.";

    }


    return;

  }


  // ===================================================
  // 현재 달
  // ===================================================

  const remainingPeriod =
    Math.max(
      100 -
      monthProgress,
      0
    );


  if (
    budget <= 0
  ) {

    monthBudgetStatus.textContent =
      `남은 기간 ${remainingPeriod}% · 공동예산이 아직 설정되지 않았어요.`;


    return;

  }


  const usedPercent =
    getUsagePercent(
      used,
      budget
    );


  const remainingBudgetPercent =
    Math.max(
      100 -
      usedPercent,
      0
    );


  monthBudgetStatus.textContent =
    `남은 기간 ${remainingPeriod}% · 남은 예산 ${remainingBudgetPercent}%`;

}


// =====================================================
// 카테고리 비율
//
// ★ 중요
// 기존 style.css 클래스명을 그대로 사용합니다.
// =====================================================

function renderCategoryRatios(
  container,
  expenseList
) {

  if (
    !container
  ) {

    return;

  }


  const total =
    expenseList.reduce(
      (
        sum,
        expense
      ) =>
        sum +
        Number(
          expense.amount ||
          0
        ),
      0
    );


  // ===================================================
  // 지출 없음
  // ===================================================

  if (
    !total
  ) {

    container.innerHTML = `
      <div class="empty-message">
        아직 지출이 없습니다.
      </div>
    `;


    return;

  }


  // ===================================================
  // 카테고리별 금액 합산
  // ===================================================

  const amounts =
    {};


  expenseList.forEach(
    (expense) => {

      const categoryName =
        expense.category ||
        "기타";


      amounts[
        categoryName
      ] =
        (
          amounts[
            categoryName
          ]

          ||

          0
        )

        +

        Number(
          expense.amount ||
          0
        );

    }
  );


  // ===================================================
  // 금액 / 퍼센트 계산
  // ===================================================

  const rows =
    Object.entries(
      amounts
    )
      .map(
        ([
          name,
          amount
        ]) => ({

          name,

          amount,

          percent:
            Math.round(
              (
                amount /
                total
              ) *
              100
            )

        })
      )
      .sort(
        (
          a,
          b
        ) =>
          b.amount -
          a.amount
      );


  container.innerHTML =
    "";


  // ===================================================
  // 기존 CSS 구조 그대로 생성
  // ===================================================

  rows.forEach(
    (row) => {

      const category =
        getCategoryInfo(
          row.name
        );


      const item =
        document.createElement(
          "div"
        );


      item.className =
        "category-ratio-item";


      item.innerHTML = `
        <div class="category-ratio-top">

          <div class="category-ratio-name">

            <span>
              ${escapeHtml(
                category.emoji
              )}
            </span>

            <strong>
              ${escapeHtml(
                categoryLabel(category)
              )}
            </strong>

          </div>


          <div class="category-ratio-number">

            <span>
              ${formatWon(
                row.amount
              )}
            </span>

            <strong>
              ${row.percent}%
            </strong>

          </div>

        </div>


        <div class="progress-track">

          <div
            class="progress-bar"
            style="width: ${Math.min(
              row.percent,
              100
            )}%"
          ></div>

        </div>
      `;


      container.appendChild(
        item
      );

    }
  );

}


// =====================================================
// 최근 거래내역
// =====================================================

function renderTransactions() {

  if (
    !transactionList
  ) {

    return;

  }


  const monthlyExpenses =
    getCurrentMonthExpenses();


  const sortMode =
    transactionSort?.value

    ||

    "date-desc";


  const sorted =
    sortExpenseList(
      monthlyExpenses,
      sortMode
    );


  // 처음에는 15개만

  const visibleExpenses =
    sorted.slice(
      0,
      transactionVisibleCount
    );


  renderTransactionList(
    transactionList,
    visibleExpenses
  );


  // ===================================================
  // 더보기 버튼
  // ===================================================

  if (
    transactionMoreBtn
  ) {

    const hasMore =
      sorted.length >
      transactionVisibleCount;


    transactionMoreBtn.hidden =
      !hasMore;


    if (
      hasMore
    ) {

      const remaining =
        sorted.length -
        transactionVisibleCount;


      transactionMoreBtn.textContent =
        `거래내역 더보기 ↓ (${remaining}개 남음)`;

    }

  }

}


function renderMonthlyIncomeList() {

  if (monthlyIncomePeriod) {

    monthlyIncomePeriod.textContent =
      `${selectedYear}년 ${selectedMonth}월`;

  }


  if (!monthlyIncomeList) {

    return;

  }


  const incomes =
    annualEntries
      .filter(
        (entry) =>
          entry.type === "income" &&
          String(entry.date || "").startsWith(
            getMonthKey()
          )
      )
      .sort(
        (a, b) =>
          String(b.date || "").localeCompare(
            String(a.date || "")
          )
      );


  if (monthlyIncomeTotal) {

    monthlyIncomeTotal.textContent =
      formatWon(
        incomes.reduce(
          (total, entry) => total + Number(entry.amount || 0),
          0
        )
      );

  }


  monthlyIncomeList.innerHTML =
    incomes.length
      ? incomes.map(
          (entry) => `
            <div class="transaction-item income-history-item">
              <div class="transaction-info">
                <h3>${escapeHtml(entry.category || "수입")}</h3>
                <p>${escapeHtml(entry.date || "")} · ${escapeHtml(entry.description || "메모 없음")}</p>
              </div>
              <div class="transaction-right">
                <strong class="transaction-amount annual-income">+${formatWon(entry.amount)}</strong>
                <div class="transaction-actions">
                  <button class="edit-monthly-income-btn" type="button" data-id="${escapeHtml(entry.id)}">수정</button>
                  <button class="delete-monthly-income-btn" type="button" data-id="${escapeHtml(entry.id)}">삭제</button>
                </div>
              </div>
            </div>
          `
        ).join("")
      : `
        <div class="empty-message">
          이번 달에 등록한 수입이 없어요.
        </div>
      `;

}


monthlyIncomeHistoryBtn?.addEventListener("click", () => {

  renderMonthlyIncomeList();
  monthlyIncomeHistoryModal.classList.add("show");

});


closeMonthlyIncomeHistoryBtn?.addEventListener("click", () => {

  monthlyIncomeHistoryModal.classList.remove("show");

});


monthlyIncomeList?.addEventListener("click", async (event) => {
  const editButton =
    event.target.closest(".edit-monthly-income-btn");

  if (editButton) {
    monthlyIncomeHistoryModal.classList.remove("show");
    openMonthlyIncomeEdit(editButton.dataset.id);
    return;
  }

  const deleteButton =
    event.target.closest(".delete-monthly-income-btn");

  if (!deleteButton) return;

  if (!await showDeleteConfirmation("이 수입 내역을 삭제할까요?")) {
    return;
  }

  try {
    await deleteDoc(
      doc(annualEntriesCollectionRef(), deleteButton.dataset.id)
    );
  }

  catch (error) {
    console.error("수입 내역 삭제 실패:", error);
    alert("수입 내역을 삭제하지 못했어요.");
  }
});


// =====================================================
// 거래내역 HTML
//
// 기존 CSS 구조 사용
// =====================================================

function renderTransactionList(
  container,
  list
) {

  if (
    !container
  ) {

    return;

  }


  container.innerHTML =
    "";


  if (
    !list.length
  ) {

    container.innerHTML = `
      <div class="empty-message">
        등록된 지출이 없습니다.
      </div>
    `;


    return;

  }


  list.forEach(
    (expense) => {

      const payerProfile =
        getProfileByUid(
          expense.payerUid
        );


      const payerName =
        payerProfile?.nickname ||
        "사용자";


      const title =
        getExpenseDisplayTitle(
          expense
        );


      const canManage =
        canCurrentUserManageExpense(
          expense
        );


      const item =
        document.createElement(
          "div"
        );


      item.className =
        "transaction-item";


      let privacyLabel =
        "";


      if (
        expense.isPrivate
      ) {

        privacyLabel =
          expense.payerUid ===
          currentUser?.uid

            ? " · 🔒 비공개"

            : " · 🔒";

      }


      item.innerHTML = `
        <div class="transaction-info">

          <h3>
            ${escapeHtml(
              title
            )}
          </h3>

          <p class="transaction-meta">

            <span class="transaction-date-category">
              ${escapeHtml(
                expense.date ||
                ""
              )}
              ·
              ${escapeHtml(
                expense.category ? categoryLabel(getCategoryInfo(expense.category)) : ""
              )}
            </span>

            <span
              class="transaction-tag ${
                expense.type === "together"
                  ? "tag-together"
                  : "tag-alone"
              }"
            >
              ${escapeHtml(
                typeLabel(
                  expense.type
                )
              )}
            </span>

            <span class="transaction-tag tag-payer">
              <span class="transaction-payer-icon">
                ${escapeHtml(
                 payerProfile?.icon ||
                "💜"
              )}
              </span>

              ${escapeHtml(
                payerName
              )}
            </span>

            ${privacyLabel}

          </p>

        </div>


        <div class="transaction-right">

          <div class="transaction-amount">
            -${formatWon(
              expense.amount
            )}
          </div>


          ${
            canManage

              ? `
                <div class="transaction-actions">

                  <button
                    type="button"
                    class="edit-expense-btn"
                    data-id="${escapeHtml(
                      expense.id
                    )}"
                  >
                    수정
                  </button>

                  <button
                    type="button"
                    class="delete-expense-btn"
                    data-id="${escapeHtml(
                      expense.id
                    )}"
                  >
                    삭제
                  </button>

                </div>
              `

              : ""
          }

        </div>
      `;


      container.appendChild(
        item
      );

    }
  );


  // ===================================================
  // 수정 버튼
  // ===================================================

  container
    .querySelectorAll(
      ".edit-expense-btn"
    )
    .forEach(
      (button) => {

        button.addEventListener(
          "click",
          () => {

            openEditExpense(
              button.dataset.id
            );

          }
        );

      }
    );


  // ===================================================
  // 삭제 버튼
  // ===================================================

  container
    .querySelectorAll(
      ".delete-expense-btn"
    )
    .forEach(
      (button) => {

        button.addEventListener(
          "click",
          () => {

            deleteExpense(
              button.dataset.id
            );

          }
        );

      }
    );

}


// =====================================================
// 월간 소비 달력
// =====================================================

function renderExpenseCalendar(
  monthlyExpenses
) {

  if (
    !expenseCalendar
  ) {

    return;

  }


  expenseCalendar.innerHTML =
    "";


  const firstDay =
    new Date(
      selectedYear,
      selectedMonth - 1,
      1
    )
      .getDay();


  const daysInMonth =
    new Date(
      selectedYear,
      selectedMonth,
      0
    )
      .getDate();


  // ===================================================
  // 날짜별 하루 총 지출
  // ===================================================

  const dailyTotals =
    {};


  monthlyExpenses.forEach(
    (expense) => {

      if (
        !expense.date
      ) {

        return;

      }


      const day =
        Number(
          expense.date.slice(
            8,
            10
          )
        );


      if (
        !day ||
        day < 1 ||
        day > daysInMonth
      ) {

        return;

      }


      dailyTotals[
        day
      ] =
        (
          dailyTotals[
            day
          ]

          ||

          0
        )

        +

        Number(
          expense.amount ||
          0
        );

    }
  );


  // ===================================================
  // 첫 주 앞쪽 빈칸
  // ===================================================

  for (
    let i = 0;
    i < firstDay;
    i++
  ) {

    const emptyCell =
      document.createElement(
        "div"
      );


    emptyCell.className =
      "calendar-day empty";


    expenseCalendar.appendChild(
      emptyCell
    );

  }


  const now =
    new Date();


  const isCurrentMonth =
    now.getFullYear() ===
      selectedYear

    &&

    now.getMonth() + 1 ===
      selectedMonth;


  // ===================================================
  // 날짜 생성
  // ===================================================

  for (
    let day = 1;
    day <= daysInMonth;
    day++
  ) {

    const amount =
      dailyTotals[
        day
      ]

      ||

      0;


    const cell =
      document.createElement(
        "div"
      );


    cell.className =
      "calendar-day";


    // 지출 있는 날

    if (
      amount > 0
    ) {

      cell.classList.add(
        "has-expense"
      );

    }


    // =================================================
    // 하루 5만원 이상 ~ 10만원 미만
    // =================================================

    if (
      amount >= 50000
      &&
      amount < 100000
    ) {

      cell.classList.add(
        "spending-medium"
      );

    }


    // =================================================
    // 하루 10만원 이상
    // =================================================

    if (
      amount >= 100000
    ) {

      cell.classList.add(
        "spending-high"
      );

    }


    // 오늘

    if (
      isCurrentMonth
      &&
      now.getDate() ===
        day
    ) {

      cell.classList.add(
        "today"
      );

    }


    // =================================================
    // 날짜 숫자
    // =================================================

    const dateElement =
      document.createElement(
        "span"
      );


    dateElement.className =
      "calendar-date";


    dateElement.textContent =
      String(
        day
      );


    cell.appendChild(
      dateElement
    );


    // =================================================
    // 하루 총 지출
    // =================================================

    if (
      amount > 0
    ) {

      const amountElement =
        document.createElement(
          "strong"
        );


      amountElement.className =
        "calendar-amount";


      amountElement.textContent =
        formatWon(
          amount
        );


      cell.appendChild(
        amountElement
      );

    }


    expenseCalendar.appendChild(
      cell
    );

  }


  // ===================================================
  // 마지막 주 뒤쪽 빈칸
  // ===================================================

  const totalCells =
    firstDay +
    daysInMonth;


  const trailingCells =
    (
      7 -
      (
        totalCells %
        7
      )
    )
    %
    7;


  for (
    let i = 0;
    i < trailingCells;
    i++
  ) {

    const emptyCell =
      document.createElement(
        "div"
      );


    emptyCell.className =
      "calendar-day empty";


    expenseCalendar.appendChild(
      emptyCell
    );

  }

}


// =====================================================
// 개인 상세화면 열기
// =====================================================

function openPersonDetail(
  uid,
  { fromHistory = false } = {}
) {

  if (
    !uid
  ) {

    return;

  }


  detailUserUid =
    uid;

  if (!fromHistory) {
    prepareBrowserDetailHistory(uid);
  }


  renderPersonDetail();


  showScreen(
    personDetailScreen
  );


  window.scrollTo({

    top:
      0,

    behavior:
      "smooth"

  });

}


// =====================================================
// 내 상세보기
// =====================================================

myDetailBtn.addEventListener(
  "click",
  () => {

    if (
      currentUser
    ) {

      openPersonDetail(
        currentUser.uid
      );

    }

  }
);


// =====================================================
// 상대 상세보기
// =====================================================

partnerDetailBtn.addEventListener(
  "click",
  () => {

    if (
      partnerProfile?.uid
    ) {

      openPersonDetail(
        partnerProfile.uid
      );

    }

  }
);


// =====================================================
// 상세화면 뒤로가기
// =====================================================

detailBackBtn.addEventListener(
  "click",
  () => {
    returnToMonthlyScreen();

  }
);
// =====================================================
// 개인 상세화면 렌더링
// =====================================================

function renderPersonDetail() {

  if (
    !detailUserUid ||
    !currentUser
  ) {

    return;

  }


  const profile =
    getProfileByUid(
      detailUserUid
    );


  if (
    !profile
  ) {

    return;

  }


  const monthlyExpenses =
    getCurrentMonthExpenses();


  const personExpenses =
    monthlyExpenses.filter(
      (expense) =>
        expense.payerUid ===
        detailUserUid
    );


  const sortedPersonExpenses =
    sortExpenseList(
      personExpenses,
      "date-desc"
    );


  const totalUsed =
    personExpenses.reduce(
      (
        sum,
        expense
      ) =>
        sum +
        Number(
          expense.amount ||
          0
        ),
      0
    );


  const budget =
    Number(
      monthlySettings
        .personalBudgets?.[
          detailUserUid
        ]
      ||
      0
    );


  const percent =
    getUsagePercent(
      totalUsed,
      budget
    );


  const remaining =
    Math.max(
      budget -
      totalUsed,
      0
    );


  // ===================================================
  // 상단 프로필
  // ===================================================

  if (
    detailPersonIcon
  ) {

    detailPersonIcon.textContent =
      profile.icon ||
      "🙂";

  }


  if (
    detailPersonName
  ) {

    detailPersonName.textContent =
      profile.nickname ||
      "사용자";

  }


  if (
    detailMonthLabel
  ) {

    detailMonthLabel.textContent =
      `${selectedMonth}월 생활비`;

  }


  // ===================================================
  // 사용금액 / 예산
  // ===================================================

  if (
    detailUsedAmount
  ) {

    detailUsedAmount.textContent =
      formatWon(
        totalUsed
      );

  }


  if (
    detailBudgetAmount
  ) {

    detailBudgetAmount.textContent =
      formatWon(
        budget
      );

  }


  if (
    detailBudgetPercent
  ) {

    detailBudgetPercent.textContent =
      budget > 0
        ? `${percent}%`
        : "0%";

  }


  if (
    detailRemainingAmount
  ) {

    detailRemainingAmount.textContent =
      formatWon(
        remaining
      );

  }


  setProgress(
    detailBudgetProgress,
    percent
  );


  // ===================================================
  // 개인 카테고리 비율
  // 기존 CSS 구조 그대로 사용
  // ===================================================

  renderCategoryRatios(
    detailCategoryList,
    personExpenses
  );


  // ===================================================
  // 혼자 / 같이 비율
  // ===================================================

  const aloneAmount =
    personExpenses
      .filter(
        (expense) =>
          expense.type ===
          "alone"
      )
      .reduce(
        (
          sum,
          expense
        ) =>
          sum +
          Number(
            expense.amount ||
            0
          ),
        0
      );


  const togetherAmount =
    personExpenses
      .filter(
        (expense) =>
          expense.type ===
          "together"
      )
      .reduce(
        (
          sum,
          expense
        ) =>
          sum +
          Number(
            expense.amount ||
            0
          ),
        0
      );


  const alonePercent =
    totalUsed > 0

      ? Math.round(
          (
            aloneAmount /
            totalUsed
          ) *
          100
        )

      : 0;


  const togetherPercent =
    totalUsed > 0

      ? Math.round(
          (
            togetherAmount /
            totalUsed
          ) *
          100
        )

      : 0;


  if (
    detailAloneAmount
  ) {

    detailAloneAmount.textContent =
      formatWon(
        aloneAmount
      );

  }


  if (
    detailAlonePercent
  ) {

    detailAlonePercent.textContent =
      `${alonePercent}%`;

  }


  if (
    detailTogetherAmount
  ) {

    detailTogetherAmount.textContent =
      formatWon(
        togetherAmount
      );

  }


  if (
    detailTogetherPercent
  ) {

    detailTogetherPercent.textContent =
      `${togetherPercent}%`;

  }


  // ===================================================
  // 개인 거래내역
  // ===================================================

  renderTransactionList(
    detailTransactionList,
    sortedPersonExpenses
  );

}


// =====================================================
// 예산 설정 모달 열기
// =====================================================

function openBudgetModal(mode = "shared") {

  if (
    !currentUser ||
    !myProfile
  ) {

    return;

  }


  budgetModalMode =
    mode;


  const myUid =
    currentUser.uid;


  const partnerUid =
    partnerProfile?.uid ||
    null;


  const personalBudgets =
    monthlySettings
      .personalBudgets ||
    {};


  if (
    sharedBudgetInput
  ) {

    sharedBudgetInput.value =
      formatMoneyInput(
        monthlySettings
          .sharedBudget ||
        0
      );

  }


  if (
    fixedBudgetInput
  ) {

    fixedBudgetInput.value =
      formatMoneyInput(
        getPersonalGroupBudget(
          myUid,
          "fixed"
        )
      );

  }


  if (
    preparedBudgetInput
  ) {

    preparedBudgetInput.value =
      formatMoneyInput(
        getPersonalGroupBudget(
          myUid,
          "prepared"
        )
      );

  }


  if (
    specialBudgetInput
  ) {

    specialBudgetInput.value =
      formatMoneyInput(
        getPersonalGroupBudget(
          myUid,
          "special"
        )
      );

  }


  if (
    myBudgetInput
  ) {

    myBudgetInput.value =
      formatMoneyInput(
        personalBudgets[
          myUid
        ] ||
        0
      );

  }


  if (
    partnerBudgetInput
  ) {

    partnerBudgetInput.value =
      formatMoneyInput(

        partnerUid

          ? (
              personalBudgets[
                partnerUid
              ] ||
              0
            )

          : 0

      );

  }


  if (
    budgetMyIcon
  ) {

    budgetMyIcon.textContent =
      myProfile.icon ||
      "🩷";

  }


  if (
    budgetMyName
  ) {

    budgetMyName.textContent =
      myProfile.nickname ||
      "나";

  }


  if (
    budgetPartnerIcon
  ) {

    budgetPartnerIcon.textContent =
      partnerProfile?.icon ||
      "💜";

  }


  if (
    budgetPartnerName
  ) {

    budgetPartnerName.textContent =
      partnerProfile?.nickname ||
      "상대방";

  }


  const modalCopy = {
    shared: {
      title: "이번 달 생활비 예산",
      description: "같이 쓰는 생활비 예산을 설정해주세요."
    },
    groups: {
      title: "지출별 예산 설정",
      description: "고정·준비·특별지출의 내 예산을 각각 설정해주세요."
    },
    personal: {
      title: "각자 생활비 예산",
      description: "각자의 한 달 생활비 예산을 설정해주세요."
    }
  }[mode];


  budgetModalTitle.textContent = modalCopy.title;
  budgetModalDescription.textContent = modalCopy.description;
  if (groupBudgetOwnerCopy) {
    groupBudgetOwnerCopy.textContent =
      `${myProfile.nickname || "나"}의 지출별 예산을 설정해주세요.`;
  }
  sharedBudgetSettingSection.hidden = mode !== "shared";
  groupBudgetSettingSection.hidden = mode !== "groups";
  personalBudgetSettingSection.hidden = mode !== "personal";


  budgetModal.classList.add(
    "show"
  );

}


// =====================================================
// 예산 설정 버튼
// =====================================================

if (
  budgetSettingBtn
) {

  budgetSettingBtn.addEventListener(
    "click",
    () => openBudgetModal("shared")
  );

}


personalBudgetSettingBtn?.addEventListener(
  "click",
  () => openBudgetModal("personal")
);


if (
  closeBudgetModal
) {

  closeBudgetModal.addEventListener(
    "click",
    () => {

      budgetModal.classList.remove(
        "show"
      );

    }
  );

}


// =====================================================
// 예산 저장
// =====================================================

async function saveBudget() {

  if (
    !currentUser ||
    !coupleId
  ) {

    return;

  }


  const myUid =
    currentUser.uid;


  const partnerUid =
    partnerProfile?.uid ||
    null;


  const sharedBudget =
    parseMoney(
      sharedBudgetInput?.value
    );


  const myBudget =
    parseMoney(
      myBudgetInput?.value
    );


  const partnerBudget =
    parseMoney(
      partnerBudgetInput?.value
    );


  const groupBudgets = {

    fixed:
      parseMoney(
        fixedBudgetInput?.value
      ),

    prepared:
      parseMoney(
        preparedBudgetInput?.value
      ),

    special:
      parseMoney(
        specialBudgetInput?.value
      )

  };


  const personalBudgets = {

    ...(monthlySettings.personalBudgets || {}),

    [myUid]:
      myBudget

  };


  const personalGroupBudgets = {
    ...(monthlySettings.personalGroupBudgets || {}),
    [myUid]: groupBudgets
  };


  if (
    partnerUid
  ) {

    personalBudgets[
      partnerUid
    ] =
      partnerBudget;

  }


  const updates = {
    updatedAt: serverTimestamp()
  };


  if (budgetModalMode === "shared") {

    updates.sharedBudget = sharedBudget;

  }


  if (budgetModalMode === "groups") {

    updates.personalGroupBudgets = personalGroupBudgets;

  }


  if (budgetModalMode === "personal") {

    updates.personalBudgets = personalBudgets;

  }


  try {

    saveBudgetBtn.disabled =
      true;


    saveBudgetBtn.textContent =
      "저장 중...";


    await setDoc(
      monthlySettingsDocRef(),
      updates,
      {
        merge:
          true
      }
    );


    budgetModal.classList.remove(
      "show"
    );

  }

  catch (error) {

    console.error(
      "예산 저장 실패:",
      error
    );


    alert(
      "예산을 저장하지 못했어요."
    );

  }

  finally {

    saveBudgetBtn.disabled =
      false;


    saveBudgetBtn.textContent =
      "저장하기";

  }

}


if (
  saveBudgetBtn
) {

  saveBudgetBtn.addEventListener(
    "click",
    saveBudget
  );

}


monthlyGroupBudgetBtn?.addEventListener(
  "click",
  () => openBudgetModal("groups")
);


// =====================================================
// 개인 연간 자산
// =====================================================

function getAnnualExpensesFromMonthly() {

  const yearPrefix =
    `${selectedAnnualYear}-`;


  return expenses
    .filter(
      (expense) =>
        expense.payerUid === currentUser?.uid &&
        !isWeddingRecord(expense) &&
        String(expense.date || "").startsWith(yearPrefix)
    )
    .reduce(
      (sum, expense) =>
        sum + Number(expense.amount || 0),
      0
    );

}


function getAnnualEntriesForSelectedYear() {

  return annualEntries.filter(
    (entry) =>
      Number(entry.year) === selectedAnnualYear ||
      String(entry.date || "").startsWith(`${selectedAnnualYear}-`)
  );

}


function getAnnualAssets() {

  const savedAssets =
    Array.isArray(annualSettings.assets)
      ? annualSettings.assets
      : [];


  if (savedAssets.length) {

    return savedAssets;

  }


  // 이전 버전의 연초 자산 값은 첫 자산 항목으로 안전하게 이어받습니다.
  return annualSettings.startAsset > 0
    ? [{ id: "legacy", name: "기존 자산", amount: annualSettings.startAsset }]
    : [];

}


const annualSpendingGroups = [
  { key: "living", label: "생활비", emoji: "🏠", help: "식비, 장보기처럼 함께 쓰는 일상 생활비예요." },
  { key: "fixed", label: "고정지출", emoji: "📌", help: "기름값, 보험, 휴대폰 요금, 구독료처럼 매달 반복되는 돈이에요." },
  { key: "prepared", label: "준비지출", emoji: "🌿", help: "명절·부모님 용돈·경조사처럼 미리 예상해 준비하는 돈이에요." },
  { key: "special", label: "특별지출", emoji: "✨", help: "여행, 선물, 자동차 수리처럼 갑자기 생기거나 큰 지출이에요." }
];


function getAnnualGroupAmount(groupKey) {

  const yearPrefix =
    `${selectedAnnualYear}-`;


  const monthlyAmount =
    expenses
      .filter(
        (expense) =>
          expense.payerUid === currentUser?.uid &&
          String(expense.date || "").startsWith(yearPrefix) &&
          getExpenseGroup(expense) === groupKey
      )
      .reduce(
        (sum, expense) => sum + Number(expense.amount || 0),
        0
      );


  const privateAmount =
    getAnnualEntriesForSelectedYear()
      .filter(
        (entry) =>
          entry.type === "expense" &&
          entry.expenseGroup === groupKey
      )
      .reduce(
        (sum, entry) => sum + Number(entry.amount || 0),
        0
      );


  return monthlyAmount + privateAmount;

}


function getAnnualGroupBudget(groupKey) {

  return Number(
    annualSettings.annualBudgets?.[groupKey] || 0
  );

}


function renderAnnualSpendingOverview(totalOutgo = 0) {

  if (!annualSpendingGrid) {

    return;

  }


  annualSpendingGrid.innerHTML =
    annualSpendingGroups.map(
      (group) => {

        const used =
          getAnnualGroupAmount(group.key);


        const percent =
          totalOutgo > 0
            ? Math.round(
              (used / totalOutgo) * 100
            )
            : 0;


        return `
          <article class="annual-spending-card">
            <span class="annual-spending-label">${group.emoji} ${group.label} <button type="button" class="theme-help-btn" data-help="${group.help}" data-title="${group.label}" data-icon="${group.emoji}" aria-label="${group.label} 설명">?</button></span>
            <strong>${formatWon(used)}</strong>
            <p>전체 지출 중</p>
            <div class="progress-track">
              <div class="progress-bar" style="width:${Math.min(percent, 100)}%"></div>
            </div>
            <b>${percent}%</b>
          </article>
        `;

      }
    ).join("");

}


annualSpendingGrid?.addEventListener("click", (event) => {

  const helpButton = event.target.closest(".theme-help-btn");

  if (!helpButton) return;

  themeHelpIcon.textContent = helpButton.dataset.icon;
  themeHelpTitle.textContent = helpButton.dataset.title;
  themeHelpText.textContent = helpButton.dataset.help;
  themeHelpModal.classList.add("show");

});


function getAnnualMonthlyRows(selectedEntries) {

  let cumulative = 0;


  return Array.from({ length: 12 }, (_, index) => {

    const month = index + 1;
    const monthKey =
      `${selectedAnnualYear}-${String(month).padStart(2, "0")}`;


    const income =
      selectedEntries
        .filter(
          (entry) =>
            entry.type === "income" &&
            String(entry.date || "").startsWith(monthKey)
        )
        .reduce(
          (sum, entry) => sum + Number(entry.amount || 0),
          0
        );


    const monthlyExpenses =
      expenses
        .filter(
          (expense) =>
            expense.payerUid === currentUser?.uid &&
            !isWeddingRecord(expense) &&
            String(expense.date || "").startsWith(monthKey)
        )
        .reduce(
          (sum, expense) => sum + Number(expense.amount || 0),
          0
        );


    const privateExpenses =
      selectedEntries
        .filter(
          (entry) =>
            entry.type === "expense" &&
            String(entry.date || "").startsWith(monthKey)
        )
        .reduce(
          (sum, entry) => sum + Number(entry.amount || 0),
          0
        );


    const expense =
      monthlyExpenses + privateExpenses;


    const net =
      income - expense;


    cumulative += net;


    return {
      month,
      income,
      expense,
      net,
      cumulative
    };

  });

}


function renderAnnualMonthlyStats(selectedEntries) {

  if (!annualMonthlyStatsContent) {

    return;

  }


  const rows =
    getAnnualMonthlyRows(selectedEntries);


  const finalCumulative =
    rows.at(-1)?.cumulative || 0;


  annualMonthlyStatsContent.innerHTML = `
    <div class="annual-monthly-list">
      ${rows.map((row) => `
        <div class="annual-monthly-row">
          <strong>${row.month}월</strong>
          <span>수입 ${formatWon(row.income)}</span>
          <span>지출 ${formatWon(row.expense)}</span>
          <b class="${row.net >= 0 ? "is-positive" : "is-negative"}">${row.net >= 0 ? "+" : "−"}${formatWon(Math.abs(row.net))}</b>
        </div>
      `).join("")}
      <div class="annual-cumulative-row">
        <strong style="font-size: 14px; font-weight: 750;">연간 누적</strong>
        <b class="${finalCumulative >= 0 ? "is-positive" : "is-negative"}" style="font-size: 16px;">${finalCumulative >= 0 ? "+" : "−"}${formatWon(Math.abs(finalCumulative))}</b>
      </div>
    </div>
  `;

}


function renderAnnualTagStats(selectedEntries) {

  if (!annualTagStatsContent) {

    return;

  }


  const yearPrefix =
    `${selectedAnnualYear}-`;


  const records = [
    ...expenses.filter(
      (expense) =>
        expense.payerUid === currentUser?.uid &&
        !isWeddingRecord(expense) &&
        String(expense.date || "").startsWith(yearPrefix)
    ),
    ...selectedEntries.filter(
      (entry) => entry.type === "expense"
    )
  ];


  const totals =
    records.reduce(
      (map, record) => {

        const label =
          categoryLabel(getCategoryInfo(record.category));


        map[label] =
          (map[label] || 0) + Number(record.amount || 0);


        return map;

      },
      Object.create(null)
    );


  const rows =
    Object.entries(totals)
      .sort((a, b) => b[1] - a[1]);


  annualTagStatsContent.innerHTML =
    rows.length
      ? `<div class="annual-tag-list">${rows.map(([label, amount]) => `
          <div>
            <span>${escapeHtml(label)}</span>
            <strong>${formatWon(amount)}</strong>
          </div>
        `).join("")}</div>`
      : `<div class="empty-message">아직 분류할 지출이 없어요.</div>`;

}


function renderAnnualScreen() {

  if (
    !annualScreen ||
    !currentUser
  ) {

    return;

  }


  if (
    annualYearTitle
  ) {

    annualYearTitle.textContent =
      `${selectedAnnualYear}년`;

  }


  const selectedEntries =
    getAnnualEntriesForSelectedYear();


  const income =
    selectedEntries
      .filter((entry) => entry.type === "income")
      .reduce(
        (sum, entry) => sum + Number(entry.amount || 0),
        0
      );


  const personalOutgo =
    selectedEntries
      .filter((entry) => entry.type === "expense")
      .reduce(
        (sum, entry) => sum + Number(entry.amount || 0),
        0
      );


  const monthlyOutgo =
    getAnnualExpensesFromMonthly();


  const totalOutgo =
    personalOutgo + monthlyOutgo;


  if (annualIncomeTotal) {

    annualIncomeTotal.textContent =
      formatWon(income);

  }


  if (annualExpenseTotal) {

    annualExpenseTotal.textContent =
      formatWon(totalOutgo);

  }


  renderAnnualSpendingOverview(totalOutgo);
  renderAnnualMonthlyStats(selectedEntries);
  renderAnnualTagStats(selectedEntries);

}


function openAnnualScreen() {

  selectedAnnualYear =
    selectedYear;


  subscribeAnnualSettings();

  renderAnnualScreen();

  showScreen(annualScreen);

}


function changeAnnualYear(amount) {

  selectedAnnualYear += amount;

  subscribeAnnualSettings();

  renderAnnualScreen();

}


annualBtn?.addEventListener("click", openAnnualScreen);

weddingBtn?.addEventListener("click", openWeddingScreen);
annualWeddingViewBtn?.addEventListener("click", openWeddingScreen);
weddingMonthlyViewBtn?.addEventListener("click", () => {
  showScreen(appScreen);
  renderApp();
});
weddingAnnualViewBtn?.addEventListener("click", openAnnualScreen);
weddingSettingsBtn?.addEventListener("click", () => settingsBtn.click());
weddingLogoutBtn?.addEventListener("click", logout);

appBottomNavButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const viewName = button.dataset.appNav;

    window.scrollTo({ top: 0, left: 0, behavior: "auto" });

    if (viewName !== "settings") {
      settingsModal?.classList.remove("show");
    }

    if (viewName === "monthly") {
      showScreen(appScreen);
      renderApp();
      return;
    }

    if (viewName === "annual") {
      openAnnualScreen();
      return;
    }

    if (viewName === "wedding") {
      openWeddingScreen();
      return;
    }

    if (viewName === "settings") {
      setAppBottomNavActive("settings");
      scrollTopBtn?.classList.remove("show");
      openSettingsModal();
    }
  });
});

weddingAddExpenseBtn?.addEventListener("click", () => openWeddingRecordModal("expense"));
weddingAddDepositBtn?.addEventListener("click", () => openWeddingRecordModal("deposit"));
closeWeddingRecordModalBtn?.addEventListener("click", () => weddingRecordModal.classList.remove("show"));

weddingChartButtons.forEach((button) => {
  button.addEventListener("click", () => {
    weddingChartMode = button.dataset.weddingChart;
    weddingChartButtons.forEach((item) => item.classList.toggle("active", item === button));
    renderWeddingScreen();
  });
});

weddingAllocationButtons.forEach((button) => {
  button.addEventListener("click", () => setWeddingAllocation(button.dataset.weddingAllocation));
});

saveWeddingRecordBtn?.addEventListener("click", async () => {
  const date = weddingRecordDate.value;
  const amount = parseMoney(weddingRecordAmount.value);
  const category = weddingRecordCategory.value.trim();
  const description = weddingRecordDescription.value.trim();
  const memo = weddingRecordMemo.value.trim();
  const payerUid = weddingRecordPayer.value;
  const allocation = [...weddingAllocationButtons].find((button) => button.classList.contains("active"))?.dataset.weddingAllocation || "together";
  const isDeposit = weddingRecordMode === "deposit";

  const depositorUids =
    [...weddingDepositorOptions.querySelectorAll("input:checked")]
      .map((input) => input.value);

  if (!date || amount <= 0 || (isDeposit && !depositorUids.length) || (!isDeposit && (!payerUid || !category || !description))) {
    alert(isDeposit ? "날짜, 금액, 입금자를 모두 입력해주세요." : "날짜, 내용, 금액, 항목을 모두 입력해주세요.");
    return;
  }

  const payload = {
    recordKind: isDeposit ? "wedding-deposit" : "wedding-expense",
    expenseGroup: "wedding",
    date,
    monthKey: date.slice(0, 7),
    amount,
    category: isDeposit ? "" : category,
    description,
    memo,
    allocation: isDeposit ? "" : allocation,
    payerUid: isDeposit ? depositorUids[0] : payerUid,
    depositorUids: isDeposit ? depositorUids : [],
    createdByUid: currentUser.uid,
    updatedAt: serverTimestamp()
  };

  try {
    saveWeddingRecordBtn.disabled = true;
    if (editingWeddingRecordId) {
      await updateDoc(doc(expensesCollectionRef(), editingWeddingRecordId), payload);
    } else {
      await setDoc(doc(expensesCollectionRef()), { ...payload, createdAt: serverTimestamp() });
    }
    weddingRecordModal.classList.remove("show");
  } catch (error) {
    console.error("결혼 기록 저장 실패:", error);
    alert("결혼 기록을 저장하지 못했어요.");
  } finally {
    saveWeddingRecordBtn.disabled = false;
  }
});

async function handleWeddingRecordAction(event) {
  const button = event.target.closest(".edit-wedding-record-btn, .delete-wedding-record-btn");
  if (!button) return;
  const record = expenses.find((item) => item.id === button.dataset.id);
  if (!record) return;

  if (button.classList.contains("edit-wedding-record-btn")) {
    openWeddingRecordModal(record.recordKind === "wedding-deposit" ? "deposit" : "expense", record);
    return;
  }

  if (!await showDeleteConfirmation("이 결혼 기록을 삭제할까요?")) return;
  deleteDoc(doc(expensesCollectionRef(), record.id)).catch((error) => {
    console.error("결혼 기록 삭제 실패:", error);
    alert("결혼 기록을 삭제하지 못했어요.");
  });
}

weddingDepositList?.addEventListener("click", handleWeddingRecordAction);
weddingExpenseList?.addEventListener("click", handleWeddingRecordAction);

annualBackBtn?.addEventListener("click", () => {

  showScreen(appScreen);

  renderApp();

});


annualSettingsBtn?.addEventListener("click", () => {

  settingsBtn.click();

});


annualLogoutBtn?.addEventListener("click", logout);


annualGoalSettingBtn?.addEventListener("click", () => {

  annualLivingBudgetInput.value =
    formatMoneyInput(getAnnualGroupBudget("living"));
  annualFixedBudgetInput.value =
    formatMoneyInput(getAnnualGroupBudget("fixed"));
  annualPreparedBudgetInput.value =
    formatMoneyInput(getAnnualGroupBudget("prepared"));
  annualSpecialBudgetInput.value =
    formatMoneyInput(getAnnualGroupBudget("special"));
  annualGoalModal.classList.add("show");

});


closeAnnualGoalModalBtn?.addEventListener("click", () => {

  annualGoalModal.classList.remove("show");

});


saveAnnualGoalsBtn?.addEventListener("click", async () => {

  try {

    saveAnnualGoalsBtn.disabled = true;

    await setDoc(
      annualSettingsDocRef(),
      {
        recordKind: "annual-settings",
        annualBudgets: {
          living: parseMoney(annualLivingBudgetInput.value),
          fixed: parseMoney(annualFixedBudgetInput.value),
          prepared: parseMoney(annualPreparedBudgetInput.value),
          special: parseMoney(annualSpecialBudgetInput.value)
        },
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    annualGoalModal.classList.remove("show");

  } catch (error) {

    console.error("연간 목표 저장 실패:", error);
    alert("연간 목표를 저장하지 못했어요.");

  } finally {

    saveAnnualGoalsBtn.disabled = false;

  }

});


function toggleAnnualFold(button, content) {

  const willOpen =
    content.hidden;


  content.hidden =
    !willOpen;
  button.setAttribute("aria-expanded", String(willOpen));
  button.classList.toggle("is-open", willOpen);

}


annualMonthlyStatsToggle?.addEventListener("click", () => {

  toggleAnnualFold(
    annualMonthlyStatsToggle,
    annualMonthlyStatsContent
  );

});


annualTagStatsToggle?.addEventListener("click", () => {

  toggleAnnualFold(
    annualTagStatsToggle,
    annualTagStatsContent
  );

});


monthlyViewBtn?.addEventListener("click", () => {

  showScreen(appScreen);
  renderApp();

});


annualMonthlyViewBtn?.addEventListener("click", () => {

  showScreen(appScreen);
  renderApp();

});

prevAnnualYearBtn?.addEventListener("click", () => changeAnnualYear(-1));

nextAnnualYearBtn?.addEventListener("click", () => changeAnnualYear(1));


saveAnnualStartAssetBtn?.addEventListener("click", async () => {

  if (!currentUser) {

    return;

  }


  try {

    await setDoc(
      annualSettingsDocRef(),
      {
        recordKind: "annual-settings",
        startAsset: parseMoney(annualStartAssetInput?.value),
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

  } catch (error) {

    console.error("연초 자산 저장 실패:", error);
    alert("연초 자산을 저장하지 못했어요.");

  }

});


annualEntryAddBtn?.addEventListener("click", () => {

  editingAnnualEntryId = null;
  saveAnnualEntryBtn.textContent = "저장하기";
  annualEntryModalTitle.textContent =
    "연간 기록 추가";
  annualEntryTypeGroup.hidden = false;
  annualEntryDate.value =
    `${selectedAnnualYear}-01-01`;
  annualEntryType.value = "income";
  annualEntryCategory.value = "";
  annualEntryAmount.value = "";
  annualEntryDescription.value = "";
  annualEntryCategory.placeholder =
    "예: 상여금, 경조사비";
  annualEntryDescription.placeholder =
    "예: 부모님 용돈";
  annualEntryModal.classList.add("show");
  requestAnimationFrame(() => annualEntryDate.focus());

});


function openMonthlyIncomeModal() {

  editingAnnualEntryId = null;
  annualEntryModalTitle.textContent =
    "수입 추가";
  annualEntryTypeGroup.hidden = true;
  annualEntryDate.value =
    getDefaultDate();
  annualEntryType.value =
    "income";
  annualEntryCategory.value =
    "";
  annualEntryAmount.value =
    "";
  annualEntryDescription.value =
    "";
  annualEntryCategory.placeholder =
    "예: 급여, 추가수당";
  annualEntryDescription.placeholder =
    "예: 추석상여";
  saveAnnualEntryBtn.textContent = "저장하기";
  annualEntryModal.classList.add("show");
  requestAnimationFrame(() => annualEntryDate.focus());

}


function openMonthlyIncomeEdit(entryId) {

  const entry =
    annualEntries.find(
      (item) => item.id === entryId && item.type === "income"
    );

  if (!entry) {
    alert("수입 내역을 찾을 수 없어요.");
    return;
  }

  editingAnnualEntryId = entry.id;
  annualEntryModalTitle.textContent = "수입 수정";
  annualEntryTypeGroup.hidden = true;
  annualEntryDate.value = entry.date || getDefaultDate();
  annualEntryType.value = "income";
  annualEntryCategory.value = entry.category || "";
  annualEntryAmount.value = formatMoneyInput(entry.amount);
  annualEntryDescription.value = entry.description || "";
  annualEntryCategory.placeholder = "예: 급여, 추가수당";
  annualEntryDescription.placeholder = "예: 추석상여";
  saveAnnualEntryBtn.textContent = "수정하기";
  annualEntryModal.classList.add("show");
  requestAnimationFrame(() => annualEntryDate.focus());

}


monthlyIncomeAddBtn?.addEventListener(
  "click",
  openMonthlyIncomeModal
);


closeAnnualEntryModalBtn?.addEventListener("click", () => {

  editingAnnualEntryId = null;
  annualEntryModal.classList.remove("show");

});


saveAnnualEntryBtn?.addEventListener("click", async () => {

  const date = annualEntryDate.value;
  const category = annualEntryCategory.value.trim();
  const amount = parseMoney(annualEntryAmount.value);


  if (!date || !category || amount <= 0) {

    alert("날짜, 항목, 금액을 모두 입력해주세요.");
    return;

  }


  try {

    saveAnnualEntryBtn.disabled = true;

    const entryPayload = {
      recordKind: "annual-entry",
      date,
      year: Number(date.slice(0, 4)),
      type: annualEntryType.value,
      category,
      amount,
      description: annualEntryDescription.value.trim(),
      updatedAt: serverTimestamp()
    };

    if (editingAnnualEntryId) {
      await updateDoc(
        doc(annualEntriesCollectionRef(), editingAnnualEntryId),
        entryPayload
      );
    }

    else {
      await setDoc(
        doc(annualEntriesCollectionRef()),
        {
          ...entryPayload,
          createdAt: serverTimestamp()
        }
      );
    }

    editingAnnualEntryId = null;
    saveAnnualEntryBtn.textContent = "저장하기";
    annualEntryModal.classList.remove("show");

  } catch (error) {

    console.error("연간 기록 저장 실패:", error);
    alert("연간 기록을 저장하지 못했어요.");

  } finally {

    saveAnnualEntryBtn.disabled = false;

  }

});


annualEntryList?.addEventListener("click", async (event) => {

  const button = event.target.closest(".delete-annual-entry-btn");


  if (!button) {

    return;

  }

  if (!await showDeleteConfirmation("이 연간 기록을 삭제할까요?")) {

    return;

  }


  try {

    await deleteDoc(
      doc(
        privateDetailsCollectionRef(),
        button.dataset.entryId
      )
    );

  } catch (error) {

    console.error("연간 기록 삭제 실패:", error);
    alert("연간 기록을 삭제하지 못했어요.");

  }

});


function renderAssetDetailList() {

  if (!assetDetailList) {

    return;

  }


  const assets =
    assetDraft ||
    getAnnualAssets();


  assetDetailList.innerHTML =
    assets.length
      ? assets.map(
          (asset, index) => `
            <div class="asset-detail-item">
              <div>
                <strong>${escapeHtml(asset.name || "자산")}</strong>
                <span>${formatWon(asset.amount)}</span>
              </div>
              <button type="button" class="delete-asset-btn" data-asset-index="${index}">삭제</button>
            </div>
          `
        ).join("")
      : `
        <div class="empty-message">
          아직 등록한 자산이 없어요. 현재 가진 잔액부터 적어보세요.
        </div>
      `;

}


assetDetailBtn?.addEventListener("click", () => {

  assetDraft =
    getAnnualAssets().map(
      (asset) => ({ ...asset })
    );

  renderAssetDetailList();
  assetNameInput.value = "";
  assetAmountInput.value = "";
  assetDetailModal.classList.add("show");

});


closeAssetDetailModalBtn?.addEventListener("click", () => {

  assetDetailModal.classList.remove("show");

});


addAssetBtn?.addEventListener("click", () => {

  const name =
    assetNameInput.value.trim();
  const amount =
    parseMoney(assetAmountInput.value);


  if (!name || amount < 0) {

    alert("자산 이름과 현재 잔액을 입력해주세요.");
    return;

  }


  assetDraft = [
    ...(assetDraft || getAnnualAssets()).filter((asset) => asset.id !== "legacy"),
    {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name,
      amount
    }
  ];


  renderAssetDetailList();
  assetNameInput.value = "";
  assetAmountInput.value = "";

});


assetDetailList?.addEventListener("click", async (event) => {

  const button =
    event.target.closest(".delete-asset-btn");


  if (!button) {

    return;

  }

  if (!await showDeleteConfirmation("이 자산 항목을 삭제할까요?")) {

    return;

  }


  assetDraft =
    [...(assetDraft || getAnnualAssets())];


  assetDraft.splice(
    Number(button.dataset.assetIndex),
    1
  );


  renderAssetDetailList();

});


saveAssetsBtn?.addEventListener("click", async () => {

  try {

    await setDoc(
      annualSettingsDocRef(),
      {
        recordKind: "annual-settings",
        assets: assetDraft || [],
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    assetDraft = null;
    assetDetailModal.classList.remove("show");

  } catch (error) {

    console.error("자산 저장 실패:", error);
    alert("자산을 저장하지 못했어요.");

  }

});


// =====================================================
// 카테고리 모달
// =====================================================

function openCategoryModal() {

  renderCategorySettingList();


  categoryModal.classList.add(
    "show"
  );

}


if (
  categorySettingBtn
) {

  categorySettingBtn.addEventListener(
    "click",
    openCategoryModal
  );

}


if (
  closeCategoryModal
) {

  closeCategoryModal.addEventListener(
    "click",
    () => {

      categoryModal.classList.remove(
        "show"
      );

    }
  );

}


// =====================================================
// 카테고리 설정 목록
// =====================================================

async function persistCategoryOrder() {
  const previous = categories;
  const next = Array.from(categorySettingList.children, row => previous[Number(row.dataset.position)]);
  if (next.every((item, index) => item === previous[index])) return;
  categories = next;
  renderCategorySettingList();
  renderCategoryOptions();
  try {
    await saveCategories(next);
  } catch (error) {
    if (categories === next) {
      categories = previous;
      renderCategorySettingList();
      renderCategoryOptions();
    }
    console.error(error);
    alert("순서를 저장하지 못했어요. 다시 시도해주세요.");
  }
}

function attachCategoryHandle(row, category, index) {
  row.dataset.position = index;
  const handle = document.createElement("button");
  handle.type = "button";
  handle.className = "category-drag";
  handle.textContent = "☰";
  handle.setAttribute("aria-label", categoryLabel(category) + " 순서 변경 (위아래 방향키)");
  row.prepend(handle);
  handle.onkeydown = event => {
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const up = event.key === "ArrowUp";
    const sibling = up ? row.previousElementSibling : row.nextElementSibling;
    if (!sibling) return;
    if (up) sibling.before(row);
    else sibling.after(row);
    persistCategoryOrder();
    categorySettingList.children[index + (up ? -1 : 1)]?.querySelector(".category-drag")?.focus();
  };
  handle.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary || categorySettingList.querySelector(".dragging")) return;
    event.preventDefault();
    const list = categorySettingList;
    const modal = list.closest(".modal-content");
    const id = event.pointerId;
    const offset = event.clientY - row.getBoundingClientRect().top;
    let y = event.clientY;
    let frame;
    list.setPointerCapture(id);
    row.classList.add("dragging");
    function update() {
      if (!row.isConnected || !modal.clientHeight) return finish(false);
      const bounds = modal.getBoundingClientRect();
      if (y < bounds.top + 44 && modal.scrollTop > 0) modal.scrollTop -= 7;
      else if (y > bounds.bottom - 44) modal.scrollTop += 7;
      row.style.transform = "";
      const center = y - offset + row.offsetHeight / 2;
      const slot = row.getBoundingClientRect();
      if (center < slot.top) {
        while (row.previousElementSibling && center < row.previousElementSibling.getBoundingClientRect().bottom) {
          row.previousElementSibling.before(row);
        }
      } else if (center > slot.bottom) {
        while (row.nextElementSibling && center > row.nextElementSibling.getBoundingClientRect().top) {
          row.nextElementSibling.after(row);
        }
      }
      const dy = y - offset - row.getBoundingClientRect().top;
      row.style.transform = "translateY(" + dy + "px)";
      frame = requestAnimationFrame(update);
    }
    function finish(save) {
      cancelAnimationFrame(frame);
      list.onpointermove = list.onpointerup = list.onlostpointercapture = list.onpointercancel = null;
      if (list.hasPointerCapture(id)) list.releasePointerCapture(id);
      row.style.transform = "";
      row.classList.remove("dragging");
      if (!row.isConnected) return;
      if (save) persistCategoryOrder();
      else renderCategorySettingList();
    }
    list.onpointermove = e => { if (e.pointerId === id) y = e.clientY; };
    list.onpointerup = e => {
      if (e.pointerId !== id) return;
      y = e.clientY;
      cancelAnimationFrame(frame);
      update();
      finish(true);
    };
    list.onpointercancel = list.onlostpointercapture = e => {
      if (e.pointerId === id) finish(false);
    };
    frame = requestAnimationFrame(update);
  };
}

function editDefaultCategory(item, category) {
  const editor = document.createElement("form");
  editor.className = "category-editor";
  editor.innerHTML = `
    <input aria-label="이모지" maxlength="4" placeholder="이모지">
    <input aria-label="카테고리 이름" maxlength="12" required>
    <button type="submit" class="category-edit-btn">저장</button>
    <button type="button" class="category-cancel-btn">취소</button>
  `;
  const [emoji, name] = editor.querySelectorAll("input");
  emoji.value = category.emoji;
  name.value = categoryLabel(category);
  const cancel = () => item.replaceChildren(...original);
  const original = Array.from(item.childNodes);
  editor.querySelector(".category-cancel-btn").onclick = cancel;
  editor.onsubmit = async event => {
    event.preventDefault();
    const label = name.value.trim();
    if (!label) return alert("카테고리 이름을 입력해주세요.");
    if (categoryNameTaken(label, category)) {
      return alert("이미 같은 이름의 카테고리가 있어요.");
    }
    if (!coupleId || !categories.includes(category)) return renderCategorySettingList();

    // 기존 지출과 연결된 name은 유지한다.
    const updated = { ...category, displayName: label, emoji: emoji.value.trim() || "📌" };
    const next = categories.map(current => current === category ? updated : current);
    for (const control of editor.elements) control.disabled = true;
    try {
      await saveCategories(next);
      // 구독 이벤트가 먼저 도착했다면 최신 목록을 유지한다.
      if (categories.includes(category)) {
        categories = next;
        renderCategoryOptions();
        renderCategorySettingList();
        renderApp();
      }
    } catch (error) {
      for (const control of editor.elements) control.disabled = false;
      console.error(error);
      alert("카테고리를 저장하지 못했어요. 다시 시도해주세요.");
    }
  };
  item.replaceChildren(editor);
  name.select();
}

function renderCategorySettingList() {

  if (
    !categorySettingList
  ) {

    return;

  }


  categorySettingList.innerHTML =
    "";


  categories.forEach(
    (
      category,
      index
    ) => {

      const item =
        document.createElement(
          "div"
        );


      item.className =
        "category-setting-item";


      item.innerHTML = `
        <div class="category-setting-name">

          <span class="category-setting-emoji">
            ${escapeHtml(
              category.emoji
            )}
          </span>

          <span>
            ${escapeHtml(
              categoryLabel(category)
            )}
          </span>

        </div>


        ${
          category.isDefault

            ? `
              <div class="category-actions">
                <span class="category-default-badge">기본</span>
                <button type="button" class="category-edit-btn">수정</button>
              </div>
            `

            : `
              <button
                type="button"
                class="category-delete-btn"
                data-index="${index}"
              >
                삭제
              </button>
            `
        }
      `;


      attachCategoryHandle(item, category, index);
      item.querySelector(".category-edit-btn")?.addEventListener("click", () => {
        editDefaultCategory(item, category);
      });

      categorySettingList.appendChild(
        item
      );

    }
  );


  categorySettingList
    .querySelectorAll(
      ".category-delete-btn"
    )
    .forEach(
      (button) => {

        button.addEventListener(
          "click",
          () => {

            const index =
              Number(
                button.dataset.index
              );


            deleteCategory(
              index
            );

          }
        );

      }
    );

}


// =====================================================
// 카테고리 저장
// =====================================================

async function saveCategories(nextCategories = categories) {

  if (
    !coupleId
  ) {

    return;

  }


  await setDoc(
    categorySettingsDocRef(),
    {

      categories: nextCategories,
      categoryOrderVersion: 2,

      updatedAt:
        serverTimestamp()

    },
    {
      merge:
        true
    }
  );

}


// =====================================================
// 카테고리 추가
// =====================================================

async function addCategory() {

  const emoji =
    newCategoryEmoji
      ?.value
      .trim()

    ||

    "📌";


  const name =
    newCategoryName
      ?.value
      .trim();


  if (
    !name
  ) {

    alert(
      "카테고리 이름을 입력해주세요."
    );


    return;

  }


  const duplicated = categoryNameTaken(name);


  if (
    duplicated
  ) {

    alert(
      "이미 같은 이름의 카테고리가 있어요."
    );


    return;

  }


  const newCategory = {

    emoji,

    name,

    isDefault:
      false

  };


  try {

    categories.push(
      newCategory
    );


    await saveCategories();


    if (
      newCategoryEmoji
    ) {

      newCategoryEmoji.value =
        "";

    }


    if (
      newCategoryName
    ) {

      newCategoryName.value =
        "";

    }


    renderCategorySettingList();

    renderCategoryOptions();

  }

  catch (error) {

    console.error(
      "카테고리 추가 실패:",
      error
    );


    categories =
      categories.filter(
        (category) =>
          category !==
          newCategory
      );


    alert(
      "카테고리를 추가하지 못했어요."
    );

  }

}


if (
  addCategoryBtn
) {

  addCategoryBtn.addEventListener(
    "click",
    addCategory
  );

}


if (
  newCategoryName
) {

  newCategoryName.addEventListener(
    "keydown",
    (event) => {

      if (
        event.key ===
        "Enter"
      ) {

        addCategory();

      }

    }
  );

}


// =====================================================
// 카테고리 삭제
// =====================================================

async function deleteCategory(
  index
) {

  const category =
    categories[
      index
    ];


  if (
    !category
  ) {

    return;

  }


  if (
    category.isDefault
  ) {

    alert(
      "기본 카테고리는 삭제할 수 없어요."
    );


    return;

  }


  const used =
    expenses.some(
      (expense) =>
        expense.category ===
        category.name
    );


  if (
    used
  ) {

    const confirmed =
      await showDeleteConfirmation(
        `"${category.name}" 카테고리를 사용한 기존 지출이 있어요. 그래도 삭제할까요?`
      );


    if (
      !confirmed
    ) {

      return;

    }

  }


  const oldCategories =
    [...categories];


  categories.splice(
    index,
    1
  );


  try {

    await saveCategories();


    renderCategorySettingList();

    renderCategoryOptions();

  }

  catch (error) {

    console.error(
      "카테고리 삭제 실패:",
      error
    );


    categories =
      oldCategories;


    alert(
      "카테고리를 삭제하지 못했어요."
    );

  }

}


// =====================================================
// 설정 모달
// =====================================================

function openSettingsModal() {

  if (
    !myProfile
  ) {

    return;

  }


  settingsNickname.value =
    myProfile.nickname ||
    "";


  selectedSettingsIcon =
    myProfile.icon ||
    "🩷";


  clearActiveIconButtons(
    settingsIconButtons
  );


  const presetExists =
    [...settingsIconButtons]
      .some(
        (button) =>
          button.dataset.icon ===
          selectedSettingsIcon
      );


  settingsIconButtons.forEach(
    (button) => {

      if (
        button.dataset.icon ===
        selectedSettingsIcon
      ) {

        button.classList.add(
          "active"
        );

      }

    }
  );


  if (
    customSettingsIcon
  ) {

    customSettingsIcon.value =
      presetExists
        ? ""
        : selectedSettingsIcon;

  }


  if (
    settingsInviteCode
  ) {

    settingsInviteCode.textContent =
      currentCouple?.inviteCode ||
      "-";

  }


  if (
    settingsPartnerName
  ) {

    settingsPartnerName.textContent =
      partnerProfile?.nickname ||
      "아직 연결되지 않았어요.";

  }


  renderAppLockSettings();

  settingsModal.scrollTop = 0;


  settingsModal.classList.add(
    "show"
  );

}


if (
  settingsBtn
) {

  settingsBtn.addEventListener(
    "click",
    openSettingsModal
  );

}


if (
  closeSettingsModal
) {

  closeSettingsModal.addEventListener(
    "click",
    () => {

      settingsModal.classList.remove(
        "show"
      );

    }
  );

}


// =====================================================
// 설정에서 프로필 저장
// =====================================================

async function saveSettingsProfile() {

  if (
    !currentUser ||
    !myProfile
  ) {

    return;

  }


  const nickname =
    settingsNickname
      .value
      .trim();


  const customIcon =
    customSettingsIcon
      ?.value
      .trim();


  const icon =
    customIcon

    ||

    selectedSettingsIcon

    ||

    myProfile.icon

    ||

    "🩷";


  if (
    !nickname
  ) {

    alert(
      "닉네임을 입력해주세요."
    );


    return;

  }


  try {

    saveSettingsProfileBtn.disabled =
      true;


    saveSettingsProfileBtn.textContent =
      "저장 중...";


    await updateDoc(
      userDocRef(
        currentUser.uid
      ),
      {

        nickname,

        icon

      }
    );


    myProfile.nickname =
      nickname;


    myProfile.icon =
      icon;


    selectedProfileIcon =
      icon;


    selectedSettingsIcon =
      icon;


    showScreen(appScreen);
    renderApp();


    settingsModal.classList.remove(
      "show"
    );

  }

  catch (error) {

    console.error(
      "프로필 수정 실패:",
      error
    );


    alert(
      "프로필을 저장하지 못했어요."
    );

  }

  finally {

    saveSettingsProfileBtn.disabled =
      false;


    saveSettingsProfileBtn.textContent =
      "저장하기";

  }

}


if (
  saveSettingsProfileBtn
) {

  saveSettingsProfileBtn.addEventListener(
    "click",
    saveSettingsProfile
  );

}


// =====================================================
// 설정 초대코드 클릭 복사
// =====================================================

if (
  settingsInviteCode
) {

  settingsInviteCode.addEventListener(
    "click",
    async () => {

      const code =
        settingsInviteCode
          .textContent
          .trim();


      if (
        !code ||
        code ===
        "-"
      ) {

        return;

      }


      try {

        await navigator.clipboard.writeText(
          code
        );


        const original =
          settingsInviteCode.textContent;


        settingsInviteCode.textContent =
          "복사 완료!";


        setTimeout(
          () => {

            settingsInviteCode.textContent =
              original;

          },
          1200
        );

      }

      catch (error) {

        console.error(
          "초대코드 복사 실패:",
          error
        );

      }

    }
  );

}


// =====================================================
// Android 앱 잠금
// =====================================================

if (appLockPinInput) {

  appLockPinInput.addEventListener("input", () => {
    appLockPinInput.value = appLockPinInput.value.replace(/\D/g, "").slice(0, 4);
  });

}


if (appLockSettingsBtn) {

  appLockSettingsBtn.addEventListener("click", () => {
    pendingAppLockPin = "";
    configureAppLockModal(appLockData ? "disable" : "setup-first");
  });

}


if (appLockForm) {

  appLockForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const pin = appLockPinInput.value;

    if (!/^\d{4}$/.test(pin)) {
      appLockMessage.textContent = "숫자 4자리를 입력해 주세요.";
      return;
    }

    if (appLockMode === "setup-first") {
      pendingAppLockPin = pin;
      configureAppLockModal("setup-confirm");
      return;
    }

    if (appLockMode === "setup-confirm") {
      if (pin !== pendingAppLockPin) {
        pendingAppLockPin = "";
        appLockMessage.textContent = "PIN이 달라요. 처음부터 다시 입력해 주세요.";
        appLockMode = "setup-first";
        appLockTitle.textContent = "앱 잠금 설정";
        appLockDescription.textContent = "새로 사용할 4자리 PIN을 입력해 주세요.";
        appLockSubmitBtn.textContent = "다음";
        appLockPinInput.value = "";
        return;
      }

      try {
        await saveAppLockData(pin);
        pendingAppLockPin = "";
        hideAppLock();
        renderAppLockSettings();
      } catch (error) {
        console.error("앱 잠금을 설정하지 못했어요.", error);
        appLockMessage.textContent = "앱 잠금을 설정하지 못했어요. 다시 시도해 주세요.";
      }

      return;
    }

    const isCorrect = await verifyAppLockPin(pin);

    if (!isCorrect) {
      appLockPinInput.value = "";
      appLockMessage.textContent = "PIN이 맞지 않아요. 다시 입력해 주세요.";
      return;
    }

    if (appLockMode === "disable") {
      try {
        await nativeBiometric.deleteData({ key: APP_LOCK_KEY });
        appLockData = null;
        hideAppLock();
        renderAppLockSettings();
      } catch (error) {
        console.error("앱 잠금을 해제하지 못했어요.", error);
        appLockMessage.textContent = "앱 잠금을 해제하지 못했어요. 다시 시도해 주세요.";
      }

      return;
    }

    finishAppUnlock();
  });

}


if (appLockBiometricBtn) {

  appLockBiometricBtn.addEventListener("click", async () => {
    try {
      await nativeBiometric.verifyIdentity({
        reason: "지갑지킴이를 열기 위해 지문을 확인해요.",
        title: "지갑지킴이 잠금 해제",
        negativeButtonText: "PIN 입력"
      });
      finishAppUnlock();
    } catch {
      appLockMessage.textContent = "지문 확인을 완료하지 못했어요. PIN으로 열 수 있어요.";
    }
  });

}


document.addEventListener("visibilitychange", () => {
  if (!appLockData || !currentUser) return;

  if (document.hidden) {
    appShouldLockOnResume = true;
    return;
  }

  if (appShouldLockOnResume) {
    appShouldLockOnResume = false;
    presentAppLock();
  }
});


// =====================================================
// 최종 초기값
// =====================================================

updatePrivacyVisibility();

renderCategoryOptions();

updateMonthTitle();

initializeBackNavigation();

initializeModalScrollLock();

initializeEntryInputFlow();
