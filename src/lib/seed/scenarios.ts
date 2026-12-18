import {
  addDays,
  addMonths,
  endOfMonth,
  getDaysInMonth,
  setDate,
  startOfMonth,
  subMonths,
} from "date-fns";
import type {
  Account,
  AccountType,
  AppNotification,
  Budget,
  CalendarReminder,
  CategorizationRule,
  Category,
  CurrencyCode,
  CurrencyExchangeRate,
  PaymentType,
  RecurringFrequency,
  RecurringPayment,
  SavingsContribution,
  SavingsGoal,
  Transaction,
  TransactionType,
} from "@/types/domain";
import { createDefaultCategories, createStarterRules } from "@/lib/db/defaults";
import { toIsoDate } from "@/lib/formatting/date";
import { firstOccurrenceOnOrAfter, occurrencesInRange } from "@/lib/calculations/recurring";
import { roundTo } from "@/lib/seed/helpers";

export const DEMO_SCENARIOS = [
  {
    id: "salaried",
    name: "Salaried employee",
    description: "A stable salary, rent, subscriptions, and steady savings — the classic monthly plan.",
    icon: "briefcase",
  },
  {
    id: "student",
    name: "University student",
    description: "Tight cash flow with allowance, campus meals, transport, and a small laptop fund.",
    icon: "graduation-cap",
  },
  {
    id: "freelancer",
    name: "Freelancer, irregular income",
    description: "Variable client payments in BDT and USD, business tools, and a tax reserve.",
    icon: "laptop",
  },
  {
    id: "household",
    name: "Household budget",
    description: "Two incomes, family groceries, school fees, and shared savings goals.",
    icon: "users",
  },
] as const;

export type DemoScenarioId = (typeof DEMO_SCENARIOS)[number]["id"];

export interface DemoDataset {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurringPayments: RecurringPayment[];
  savingsGoals: SavingsGoal[];
  savingsContributions: SavingsContribution[];
  categorizationRules: CategorizationRule[];
  notifications: AppNotification[];
  exchangeRates: CurrencyExchangeRate[];
  reminders: CalendarReminder[];
}

interface AccountSeed {
  key: string;
  name: string;
  type: AccountType;
  opening: number;
  color: string;
  icon: string;
  currency?: CurrencyCode;
  institution?: string;
}

interface RecurringSeed {
  key: string;
  name: string;
  amount: number;
  type: PaymentType;
  categoryId: string | null;
  account: string;
  frequency?: RecurringFrequency;
  income?: boolean;
  offsetDays?: number;
  /** Day of next month for the next occurrence. */
  nextMonthDay?: number;
  reminderDaysBefore?: number;
}

interface TemplateSeed {
  categoryId: string;
  merchants: string[];
  descriptions: string[];
  min: number;
  max: number;
  count: [number, number];
  account: string;
  step?: number;
  currency?: CurrencyCode;
}

interface BudgetSeed {
  categoryId: string | null;
  name: string;
  /** Desired current-spend ÷ limit ratio. > 1 produces an exceeded budget. */
  targetUsage: number;
  minLimit: number;
}

interface GoalSeed {
  key: string;
  name: string;
  target: number;
  monthly: number;
  icon: string;
  color: string;
  startMonthsAgo: number;
  targetMonthsFromNow: number | null;
}

interface ScenarioConfig {
  accounts: AccountSeed[];
  incomes: RecurringSeed[];
  recurring: RecurringSeed[];
  templates: TemplateSeed[];
  usdTemplates?: TemplateSeed[];
  usdRate?: number;
  transfers: { from: string; to: string; amount: number; day: number; label: string }[];
  refunds: { monthsAgo: number; merchant: string; description: string; amount: number; categoryId: string; account: string }[];
  budgets: BudgetSeed[];
  goals: GoalSeed[];
  extraRules?: { id: string; name: string; field: "merchant" | "description"; value: string; categoryId: string; priority: number }[];
}

const SALARIED: ScenarioConfig = {
  accounts: [
    { key: "bank", name: "City Bank · Demo Checking", type: "bank", opening: 52000, color: "#2F6F5E", icon: "landmark", institution: "Demo Bank" },
    { key: "cash", name: "Cash Wallet", type: "cash", opening: 5000, color: "#C27A1A", icon: "wallet" },
    { key: "savings", name: "High-Yield Savings", type: "savings", opening: 85000, color: "#2B6CB0", icon: "piggy-bank", institution: "Demo Bank" },
    { key: "usd", name: "USD Travel Card · Demo", type: "wallet", currency: "USD", opening: 180, color: "#7C5CBF", icon: "credit-card", institution: "Demo Bank" },
  ],
  incomes: [
    { key: "salary", name: "Monthly salary", amount: 88000, type: "income", categoryId: "cat-salary", account: "bank", income: true, nextMonthDay: 1, reminderDaysBefore: 2 },
  ],
  recurring: [
    { key: "rent", name: "Monthly rent", amount: 18000, type: "expense", categoryId: "cat-housing", account: "bank", nextMonthDay: 5, reminderDaysBefore: 3 },
    { key: "netflix", name: "Netflix", amount: 800, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 2 },
    { key: "spotify", name: "Spotify Premium", amount: 249, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 6 },
    { key: "internet", name: "Home internet", amount: 1200, type: "expense", categoryId: "cat-utilities", account: "bank", offsetDays: 9 },
    { key: "gym", name: "Gym membership", amount: 2000, type: "expense", categoryId: "cat-personal-care", account: "bank", offsetDays: 13 },
    { key: "cloud", name: "Cloud storage plan", amount: 12, type: "expense", categoryId: "cat-subscriptions", account: "usd", offsetDays: 5, reminderDaysBefore: 2 },
  ],
  templates: [
    { categoryId: "cat-groceries", merchants: ["Shwapno", "Agora", "Meena Bazar", "Unimart"], descriptions: ["Weekly groceries", "Fresh produce", "Pantry restock"], min: 900, max: 3200, step: 20, count: [4, 5], account: "bank" },
    { categoryId: "cat-food-dining", merchants: ["Kacchi Bhai", "Chillox", "Cafe Rio", "Pizza Hut", "Foodpanda"], descriptions: ["Dinner out", "Lunch with colleagues", "Weekend takeaway"], min: 240, max: 1450, step: 10, count: [5, 7], account: "bank" },
    { categoryId: "cat-food-dining", merchants: ["Office cafeteria", "Local restaurant", "Sandwich corner"], descriptions: ["Lunch", "Tea and snacks", "Quick bite"], min: 120, max: 420, step: 10, count: [5, 8], account: "cash" },
    { categoryId: "cat-transportation", merchants: ["Uber", "Pathao", "Rickshaw", "BRTC Metro Bus", "CNG auto-rickshaw"], descriptions: ["Ride to office", "Evening ride home", "Weekend trip"], min: 70, max: 520, step: 5, count: [8, 11], account: "cash" },
    { categoryId: "cat-utilities", merchants: ["DPDC Electricity"], descriptions: ["Monthly electricity bill"], min: 1900, max: 2900, step: 10, count: [1, 1], account: "bank" },
    { categoryId: "cat-utilities", merchants: ["Robi"], descriptions: ["Mobile recharge"], min: 300, max: 700, step: 10, count: [1, 2], account: "cash" },
    { categoryId: "cat-shopping", merchants: ["Daraz", "Aarong", "Sailor", "Bashundhara City"], descriptions: ["Online order", "Clothing", "Household items"], min: 650, max: 5400, step: 50, count: [2, 3], account: "bank" },
    { categoryId: "cat-entertainment", merchants: ["Star Cineplex", "Dhaka Comedy Club", "Game top-up"], descriptions: ["Movie night", "Weekend outing", "Game top-up"], min: 300, max: 1800, step: 50, count: [2, 3], account: "cash" },
    { categoryId: "cat-healthcare", merchants: ["Lazz Pharma", "Popular Diagnostic"], descriptions: ["Pharmacy", "Lab tests"], min: 350, max: 2400, step: 20, count: [1, 1], account: "bank" },
    { categoryId: "cat-personal-care", merchants: ["Persona", "Local salon"], descriptions: ["Grooming", "Skincare"], min: 250, max: 1500, step: 20, count: [1, 2], account: "cash" },
    { categoryId: "cat-education", merchants: ["Coursera", "Nilkhet Book Stall"], descriptions: ["Online course", "Technical books"], min: 800, max: 3200, step: 50, count: [0, 1], account: "bank" },
    { categoryId: "cat-family", merchants: ["Parents support"], descriptions: ["Support for parents"], min: 1500, max: 3000, step: 100, count: [1, 1], account: "bank" },
    { categoryId: "cat-travel", merchants: ["Green Line", "Hotel Sea Crown"], descriptions: ["Bus ticket to Chattogram", "Weekend hotel booking"], min: 1400, max: 6500, step: 50, count: [0, 1], account: "bank" },
  ],
  usdTemplates: [
    { categoryId: "cat-shopping", merchants: ["Amazon"], descriptions: ["Digital purchase"], min: 12, max: 45, step: 1, count: [0, 1], account: "usd", currency: "USD" },
  ],
  usdRate: 122.5,
  transfers: [
    { from: "bank", to: "savings", amount: 8000, day: 2, label: "Monthly savings transfer" },
    { from: "bank", to: "cash", amount: 10000, day: 8, label: "ATM withdrawal" },
  ],
  refunds: [
    { monthsAgo: 2, merchant: "Daraz", description: "Returned order refund", amount: 1850, categoryId: "cat-shopping", account: "bank" },
    { monthsAgo: 1, merchant: "Foodpanda", description: "Missing item refund", amount: 320, categoryId: "cat-food-dining", account: "cash" },
  ],
  budgets: [
    { categoryId: "cat-groceries", name: "Groceries", targetUsage: 0.88, minLimit: 14000 },
    { categoryId: "cat-food-dining", name: "Food & Dining", targetUsage: 0.74, minLimit: 9000 },
    { categoryId: "cat-transportation", name: "Transportation", targetUsage: 0.68, minLimit: 4000 },
    { categoryId: "cat-shopping", name: "Shopping", targetUsage: 1.14, minLimit: 5000 },
    { categoryId: "cat-utilities", name: "Utilities", targetUsage: 0.82, minLimit: 4500 },
    { categoryId: null, name: "Overall monthly spending", targetUsage: 0.78, minLimit: 55000 },
  ],
  goals: [
    { key: "emergency", name: "Emergency fund", target: 150000, monthly: 8000, icon: "shield", color: "#2F6F5E", startMonthsAgo: 5, targetMonthsFromNow: 10 },
    { key: "laptop", name: "New laptop", target: 140000, monthly: 5000, icon: "laptop", color: "#2B6CB0", startMonthsAgo: 5, targetMonthsFromNow: 8 },
    { key: "trip", name: "Cox's Bazar trip", target: 30000, monthly: 4000, icon: "plane", color: "#C27A1A", startMonthsAgo: 2, targetMonthsFromNow: 3 },
  ],
  extraRules: [
    { id: "demo-rule-foodpanda", name: "Foodpanda orders", field: "merchant", value: "foodpanda", categoryId: "cat-food-dining", priority: 15 },
    { id: "demo-rule-swapno", name: "Shwapno groceries", field: "merchant", value: "shwapno", categoryId: "cat-groceries", priority: 15 },
  ],
};

const STUDENT: ScenarioConfig = {
  accounts: [
    { key: "cash", name: "Cash Wallet", type: "cash", opening: 3000, color: "#C27A1A", icon: "wallet" },
    { key: "bank", name: "Student Bank Account · Demo", type: "bank", opening: 9500, color: "#2F6F5E", icon: "landmark", institution: "Demo Bank" },
    { key: "savings", name: "Savings Pot", type: "savings", opening: 12000, color: "#2B6CB0", icon: "piggy-bank" },
  ],
  incomes: [
    { key: "family", name: "Family support", amount: 14000, type: "income", categoryId: "cat-other-income", account: "bank", income: true, nextMonthDay: 2, reminderDaysBefore: 2 },
  ],
  recurring: [
    { key: "tuition", name: "University tuition instalment", amount: 3500, type: "expense", categoryId: "cat-education", account: "bank", nextMonthDay: 7, reminderDaysBefore: 3 },
    { key: "spotify", name: "Spotify Student", amount: 149, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 4 },
  ],
  templates: [
    { categoryId: "cat-food-dining", merchants: ["University cafeteria", "Kacchi Bhai", "Chillox", "Street food stall"], descriptions: ["Campus lunch", "Dinner with friends", "Evening snacks"], min: 80, max: 550, step: 10, count: [8, 11], account: "cash" },
    { categoryId: "cat-transportation", merchants: ["BRTC Bus", "Pathao", "Rickshaw"], descriptions: ["Campus commute", "Ride home", "Shared rickshaw"], min: 30, max: 260, step: 5, count: [8, 11], account: "cash" },
    { categoryId: "cat-groceries", merchants: ["Local grocery", "Agora"], descriptions: ["Room snacks", "Weekly essentials"], min: 250, max: 1100, step: 10, count: [2, 3], account: "cash" },
    { categoryId: "cat-education", merchants: ["Nilkhet Book Stall", "Printing press"], descriptions: ["Reference books", "Photocopies and printing"], min: 120, max: 950, step: 10, count: [1, 2], account: "cash" },
    { categoryId: "cat-entertainment", merchants: ["Star Cineplex", "Game top-up", "Football turf"], descriptions: ["Movie night", "Game credits", "Five-a-side football"], min: 150, max: 850, step: 50, count: [1, 2], account: "cash" },
    { categoryId: "cat-shopping", merchants: ["Daraz", "Bata"], descriptions: ["Sneakers", "Online order"], min: 450, max: 2600, step: 50, count: [0, 1], account: "bank" },
    { categoryId: "cat-personal-care", merchants: ["Local salon", "Lazz Pharma"], descriptions: ["Haircut", "Pharmacy"], min: 120, max: 600, step: 10, count: [1, 2], account: "cash" },
  ],
  transfers: [{ from: "bank", to: "cash", amount: 8500, day: 4, label: "Monthly cash withdrawal" }],
  refunds: [{ monthsAgo: 1, merchant: "Daraz", description: "Sneaker size exchange refund", amount: 600, categoryId: "cat-shopping", account: "bank" }],
  budgets: [
    { categoryId: "cat-food-dining", name: "Food & Dining", targetUsage: 0.9, minLimit: 3500 },
    { categoryId: "cat-transportation", name: "Transportation", targetUsage: 0.72, minLimit: 1000 },
    { categoryId: "cat-entertainment", name: "Entertainment", targetUsage: 1.15, minLimit: 800 },
    { categoryId: null, name: "Overall monthly spending", targetUsage: 0.84, minLimit: 13000 },
  ],
  goals: [
    { key: "laptop", name: "Laptop fund", target: 90000, monthly: 1500, icon: "laptop", color: "#2B6CB0", startMonthsAgo: 5, targetMonthsFromNow: 12 },
    { key: "buffer", name: "Emergency buffer", target: 15000, monthly: 1000, icon: "shield", color: "#2F6F5E", startMonthsAgo: 4, targetMonthsFromNow: 6 },
  ],
};

const FREELANCER: ScenarioConfig = {
  accounts: [
    { key: "bank", name: "Freelance Business Account · Demo", type: "bank", opening: 36000, color: "#2F6F5E", icon: "landmark", institution: "Demo Bank" },
    { key: "wallet", name: "Personal Wallet", type: "wallet", opening: 7000, color: "#C27A1A", icon: "smartphone" },
    { key: "savings", name: "Tax & Savings", type: "savings", opening: 24000, color: "#2B6CB0", icon: "piggy-bank", institution: "Demo Bank" },
    { key: "usd", name: "USD Client Card · Demo", type: "wallet", currency: "USD", opening: 320, color: "#7C5CBF", icon: "credit-card", institution: "Demo Bank" },
  ],
  incomes: [],
  recurring: [
    { key: "rent", name: "Monthly rent", amount: 15000, type: "expense", categoryId: "cat-housing", account: "bank", nextMonthDay: 3, reminderDaysBefore: 3 },
    { key: "netflix", name: "Netflix", amount: 800, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 3 },
    { key: "internet", name: "Home internet", amount: 1200, type: "expense", categoryId: "cat-utilities", account: "bank", offsetDays: 8 },
    { key: "adobe", name: "Creative Cloud plan", amount: 2100, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 11 },
    { key: "coworking", name: "Coworking desk", amount: 4500, type: "expense", categoryId: "cat-housing", account: "bank", offsetDays: 15, reminderDaysBefore: 3 },
  ],
  templates: [
    { categoryId: "cat-food-dining", merchants: ["Cafe Rio", "Chillox", "Foodpanda", "Kacchi Bhai"], descriptions: ["Working lunch", "Dinner out", "Coffee and snacks"], min: 220, max: 1300, step: 10, count: [7, 10], account: "wallet" },
    { categoryId: "cat-groceries", merchants: ["Shwapno", "Agora", "Unimart"], descriptions: ["Weekly groceries", "Pantry restock"], min: 800, max: 2800, step: 20, count: [3, 4], account: "bank" },
    { categoryId: "cat-transportation", merchants: ["Uber", "Pathao", "CNG auto-rickshaw"], descriptions: ["Client meeting ride", "Ride home"], min: 80, max: 480, step: 5, count: [6, 9], account: "wallet" },
    { categoryId: "cat-utilities", merchants: ["DPDC Electricity"], descriptions: ["Monthly electricity bill"], min: 1600, max: 2500, step: 10, count: [1, 1], account: "bank" },
    { categoryId: "cat-utilities", merchants: ["Robi"], descriptions: ["Mobile and data recharge"], min: 500, max: 900, step: 10, count: [1, 2], account: "wallet" },
    { categoryId: "cat-shopping", merchants: ["Daraz", "Bashundhara City"], descriptions: ["Work accessories", "Clothing"], min: 600, max: 3600, step: 50, count: [1, 2], account: "bank" },
    { categoryId: "cat-education", merchants: ["Coursera", "Udemy"], descriptions: ["Skill course"], min: 900, max: 2800, step: 50, count: [1, 1], account: "bank" },
    { categoryId: "cat-entertainment", merchants: ["Star Cineplex", "Dhaka Comedy Club"], descriptions: ["Movie night", "Night out"], min: 300, max: 1500, step: 50, count: [1, 2], account: "wallet" },
    { categoryId: "cat-healthcare", merchants: ["Lazz Pharma", "Popular Diagnostic"], descriptions: ["Pharmacy", "Health check-up"], min: 300, max: 2000, step: 20, count: [1, 1], account: "bank" },
    { categoryId: "cat-personal-care", merchants: ["Persona", "Local salon"], descriptions: ["Grooming", "Haircut"], min: 200, max: 1200, step: 20, count: [1, 2], account: "wallet" },
  ],
  usdTemplates: [
    { categoryId: "cat-subscriptions", merchants: ["Tool stack weekly", "Cloud compute"], descriptions: ["Tool subscription", "Cloud compute"], min: 12, max: 38, step: 1, count: [1, 2], account: "usd", currency: "USD" },
    { categoryId: "cat-shopping", merchants: ["Amazon"], descriptions: ["Equipment purchase"], min: 25, max: 90, step: 1, count: [0, 1], account: "usd", currency: "USD" },
  ],
  usdRate: 122.5,
  transfers: [
    { from: "bank", to: "savings", amount: 12000, day: 6, label: "Monthly tax reserve transfer" },
    { from: "bank", to: "wallet", amount: 12000, day: 10, label: "Personal spending transfer" },
  ],
  refunds: [{ monthsAgo: 2, merchant: "Daraz", description: "Faulty keyboard refund", amount: 2400, categoryId: "cat-shopping", account: "bank" }],
  budgets: [
    { categoryId: "cat-food-dining", name: "Food & Dining", targetUsage: 0.8, minLimit: 10000 },
    { categoryId: "cat-groceries", name: "Groceries", targetUsage: 0.86, minLimit: 9000 },
    { categoryId: "cat-shopping", name: "Shopping", targetUsage: 1.16, minLimit: 4000 },
    { categoryId: "cat-utilities", name: "Utilities", targetUsage: 0.7, minLimit: 3500 },
    { categoryId: null, name: "Overall monthly spending", targetUsage: 0.8, minLimit: 48000 },
  ],
  goals: [
    { key: "tax", name: "Tax reserve", target: 80000, monthly: 12000, icon: "receipt-text", color: "#2F6F5E", startMonthsAgo: 5, targetMonthsFromNow: 6 },
    { key: "emergency", name: "Emergency fund", target: 100000, monthly: 6000, icon: "shield", color: "#2B6CB0", startMonthsAgo: 4, targetMonthsFromNow: 9 },
    { key: "macbook", name: "Workstation upgrade", target: 180000, monthly: 7000, icon: "laptop", color: "#7C5CBF", startMonthsAgo: 3, targetMonthsFromNow: 12 },
  ],
  extraRules: [
    { id: "demo-rule-coworking", name: "Coworking spaces", field: "merchant", value: "coworking", categoryId: "cat-housing", priority: 15 },
  ],
};

const HOUSEHOLD: ScenarioConfig = {
  accounts: [
    { key: "bank", name: "Joint Household Account · Demo", type: "bank", opening: 64000, color: "#2F6F5E", icon: "landmark", institution: "Demo Bank" },
    { key: "cash", name: "Family Cash", type: "cash", opening: 7000, color: "#C27A1A", icon: "wallet" },
    { key: "savings", name: "Emergency Savings", type: "savings", opening: 110000, color: "#2B6CB0", icon: "piggy-bank", institution: "Demo Bank" },
    { key: "usd", name: "USD Family Card · Demo", type: "wallet", currency: "USD", opening: 240, color: "#7C5CBF", icon: "credit-card", institution: "Demo Bank" },
  ],
  incomes: [
    { key: "salary", name: "Salary — primary earner", amount: 78000, type: "income", categoryId: "cat-salary", account: "bank", income: true, nextMonthDay: 1, reminderDaysBefore: 2 },
    { key: "spouse", name: "Salary — spouse", amount: 42000, type: "income", categoryId: "cat-salary", account: "bank", income: true, nextMonthDay: 1, reminderDaysBefore: 2 },
  ],
  recurring: [
    { key: "rent", name: "Apartment rent", amount: 22000, type: "expense", categoryId: "cat-housing", account: "bank", nextMonthDay: 4, reminderDaysBefore: 3 },
    { key: "school", name: "School fee", amount: 8500, type: "expense", categoryId: "cat-education", account: "bank", nextMonthDay: 7, reminderDaysBefore: 3 },
    { key: "netflix", name: "Netflix", amount: 800, type: "expense", categoryId: "cat-subscriptions", account: "bank", offsetDays: 2 },
    { key: "internet", name: "Home internet", amount: 1500, type: "expense", categoryId: "cat-utilities", account: "bank", offsetDays: 9 },
    { key: "parents", name: "Support for parents", amount: 5000, type: "expense", categoryId: "cat-family", account: "bank", offsetDays: 12 },
    { key: "driving", name: "Driving school fee", amount: 5500, type: "expense", categoryId: "cat-education", account: "bank", offsetDays: 18 },
    { key: "domain", name: "Cloud storage (annual)", amount: 5800, type: "expense", categoryId: "cat-subscriptions", account: "bank", frequency: "yearly", offsetDays: 40, reminderDaysBefore: 5 },
  ],
  templates: [
    { categoryId: "cat-groceries", merchants: ["Shwapno", "Agora", "Meena Bazar", "Unimart"], descriptions: ["Family groceries", "Weekly produce", "Pantry restock"], min: 1200, max: 4200, step: 20, count: [6, 8], account: "bank" },
    { categoryId: "cat-food-dining", merchants: ["Kacchi Bhai", "Pizza Hut", "Chillox", "Foodpanda"], descriptions: ["Family dinner", "Weekend takeaway", "Friday lunch"], min: 350, max: 2200, step: 20, count: [3, 5], account: "bank" },
    { categoryId: "cat-transportation", merchants: ["Uber", "Pathao", "CNG auto-rickshaw", "BRTC Bus"], descriptions: ["Office commute", "School run", "Family outing"], min: 80, max: 700, step: 10, count: [8, 12], account: "cash" },
    { categoryId: "cat-utilities", merchants: ["DPDC Electricity"], descriptions: ["Monthly electricity bill"], min: 2600, max: 3900, step: 20, count: [1, 1], account: "bank" },
    { categoryId: "cat-utilities", merchants: ["Titas Gas", "WASA Water"], descriptions: ["Gas bill", "Water bill"], min: 450, max: 1300, step: 10, count: [2, 2], account: "bank" },
    { categoryId: "cat-healthcare", merchants: ["Lazz Pharma", "Praava Health"], descriptions: ["Family pharmacy", "Doctor visit"], min: 450, max: 3400, step: 20, count: [1, 2], account: "bank" },
    { categoryId: "cat-shopping", merchants: ["Daraz", "Aarong", "Bashundhara City"], descriptions: ["Household items", "Clothing for the kids", "Online order"], min: 800, max: 5200, step: 50, count: [2, 3], account: "bank" },
    { categoryId: "cat-entertainment", merchants: ["Star Cineplex", "Dhaka Comedy Club"], descriptions: ["Family movie night", "Weekend outing"], min: 400, max: 2200, step: 50, count: [1, 2], account: "cash" },
    { categoryId: "cat-personal-care", merchants: ["Persona", "Local salon"], descriptions: ["Grooming", "Salon visit"], min: 300, max: 1600, step: 20, count: [2, 3], account: "cash" },
    { categoryId: "cat-family", merchants: ["Family gathering"], descriptions: ["Hosting relatives", "Gifts for family"], min: 1200, max: 3800, step: 50, count: [0, 1], account: "bank" },
  ],
  usdTemplates: [
    { categoryId: "cat-education", merchants: ["Coursera", "Storytel"], descriptions: ["Kids learning app", "Online course"], min: 10, max: 32, step: 1, count: [0, 1], account: "usd", currency: "USD" },
  ],
  usdRate: 122.5,
  transfers: [
    { from: "bank", to: "savings", amount: 12000, day: 2, label: "Monthly emergency fund transfer" },
    { from: "bank", to: "cash", amount: 8500, day: 6, label: "Household cash withdrawal" },
  ],
  refunds: [{ monthsAgo: 1, merchant: "Daraz", description: "Returned kitchen set refund", amount: 2100, categoryId: "cat-shopping", account: "bank" }],
  budgets: [
    { categoryId: "cat-groceries", name: "Groceries", targetUsage: 0.9, minLimit: 20000 },
    { categoryId: "cat-food-dining", name: "Food & Dining", targetUsage: 0.72, minLimit: 8000 },
    { categoryId: "cat-transportation", name: "Transportation", targetUsage: 0.75, minLimit: 5000 },
    { categoryId: "cat-shopping", name: "Shopping", targetUsage: 1.15, minLimit: 7000 },
    { categoryId: "cat-utilities", name: "Utilities", targetUsage: 0.8, minLimit: 6500 },
    { categoryId: null, name: "Overall monthly spending", targetUsage: 0.82, minLimit: 85000 },
  ],
  goals: [
    { key: "emergency", name: "Family emergency fund", target: 250000, monthly: 12000, icon: "shield", color: "#2F6F5E", startMonthsAgo: 5, targetMonthsFromNow: 12 },
    { key: "education", name: "Children's education fund", target: 300000, monthly: 8000, icon: "graduation-cap", color: "#2B6CB0", startMonthsAgo: 4, targetMonthsFromNow: 18 },
    { key: "vacation", name: "Family vacation", target: 60000, monthly: 4000, icon: "plane", color: "#C27A1A", startMonthsAgo: 3, targetMonthsFromNow: 8 },
  ],
};

const SCENARIO_CONFIGS: Record<DemoScenarioId, ScenarioConfig> = {
  salaried: SALARIED,
  student: STUDENT,
  freelancer: FREELANCER,
  household: HOUSEHOLD,
};

function hashSeed(text: string): number {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Keeps the day-of-month at 28 or below so anchored monthly steps never clamp. */
function safeAnchor(target: Date): Date {
  let cursor = target;
  while (cursor.getDate() > 28) cursor = addDays(cursor, 1);
  return cursor;
}

function buildRecurringRule(
  seed: RecurringSeed,
  scenarioId: DemoScenarioId,
  now: Date,
  stamp: string,
): RecurringPayment {
  const today = toIsoDate(now);
  const frequency = seed.frequency ?? "monthly";
  let target: Date;
  if (seed.nextMonthDay) {
    const nextMonth = startOfMonth(addMonths(now, 1));
    target = setDate(nextMonth, Math.min(seed.nextMonthDay, getDaysInMonth(nextMonth)));
  } else {
    target = addDays(now, seed.offsetDays ?? 10);
  }
  target = safeAnchor(target);

  let startDate: string;
  if (frequency === "yearly") startDate = toIsoDate(addMonths(target, -24));
  else if (seed.income) startDate = toIsoDate(addMonths(target, -6));
  else startDate = toIsoDate(addMonths(target, -5));

  const schedule = { startDate, frequency, interval: 1, endDate: null };
  const nextDueDate = firstOccurrenceOnOrAfter(schedule, today) ?? toIsoDate(target);

  return {
    id: `demo-rec-${scenarioId}-${seed.key}`,
    name: seed.name,
    amountMinor: seed.amount * 100,
    currency: seed.account === "usd" ? "USD" : "BDT",
    type: seed.type,
    categoryId: seed.categoryId,
    accountId: `demo-acc-${scenarioId}-${seed.account}`,
    frequency,
    interval: 1,
    startDate,
    nextDueDate,
    endDate: null,
    status: "active",
    reminderDaysBefore: seed.reminderDaysBefore ?? 3,
    notes: "",
    createdAt: stamp,
    updatedAt: stamp,
  };
}

/**
 * Builds a complete, internally consistent demo dataset around `now` so the
 * dashboard always has current-month activity, upcoming bills, and budget
 * progress. No network access and no real personal data are involved.
 */
export function buildDemoDataset(scenarioId: DemoScenarioId, now: Date = new Date()): DemoDataset {
  const config = SCENARIO_CONFIGS[scenarioId];
  const rng = mulberry32(hashSeed(scenarioId));
  const stamp = new Date(now).toISOString();
  const today = toIsoDate(now);
  const windowStart = toIsoDate(startOfMonth(subMonths(now, 5)));

  const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
  const pick = <T,>(items: T[]): T => items[Math.floor(rng() * items.length)];

  const accountId = (key: string) => `demo-acc-${scenarioId}-${key}`;

  const accounts: Account[] = config.accounts.map((seed) => ({
    id: accountId(seed.key),
    name: seed.name,
    type: seed.type,
    currency: seed.currency ?? "BDT",
    openingBalanceMinor: seed.opening * 100,
    archived: false,
    color: seed.color,
    icon: seed.icon,
    institution: seed.institution,
    isDemo: true,
    createdAt: stamp,
    updatedAt: stamp,
  }));

  const categories = createDefaultCategories();
  const recurringPayments = [...config.incomes, ...config.recurring].map((seed) => buildRecurringRule(seed, scenarioId, now, stamp));

  const transactions: Transaction[] = [];
  let counter = 0;
  const pushTransaction = (input: {
    date: string;
    type: TransactionType;
    amountMinor: number;
    currency?: CurrencyCode;
    categoryId: string | null;
    account: string;
    description: string;
    merchant: string;
    notes?: string;
    tags?: string[];
    transferAccount?: string;
    transferAmountMinor?: number | null;
    recurringRuleId?: string | null;
  }) => {
    counter += 1;
    transactions.push({
      id: `demo-tx-${scenarioId}-${counter}`,
      description: input.description,
      merchant: input.merchant,
      amountMinor: input.amountMinor,
      currency: input.currency ?? "BDT",
      type: input.type,
      categoryId: input.categoryId,
      accountId: accountId(input.account),
      transferAccountId: input.transferAccount ? accountId(input.transferAccount) : null,
      transferAmountMinor: input.transferAmountMinor ?? null,
      date: input.date,
      notes: input.notes ?? "",
      tags: input.tags ?? [],
      source: "demo",
      recurringRuleId: input.recurringRuleId ?? null,
      importBatchId: null,
      createdAt: stamp,
      updatedAt: stamp,
    });
  };

  // 1. History generated from recurring schedules (one row per past occurrence).
  for (const rule of recurringPayments) {
    const dates = occurrencesInRange(rule, { start: windowStart, end: today });
    for (const date of dates) {
      if (date >= rule.nextDueDate) continue;
      pushTransaction({
        date,
        type: rule.type,
        amountMinor: rule.amountMinor,
        currency: rule.currency,
        categoryId: rule.categoryId,
        account: rule.accountId.replace(`demo-acc-${scenarioId}-`, ""),
        description: rule.name,
        merchant: rule.name,
        notes: "Recurring payment generated by the demo schedule.",
        recurringRuleId: rule.id,
      });
    }
  }

  // 2. Variable day-to-day spending across six months.
  for (let monthOffset = -5; monthOffset <= 0; monthOffset += 1) {
    const monthStart = startOfMonth(addMonths(now, monthOffset));
    const monthEnd = monthOffset === 0 ? now : endOfMonth(monthStart);
    const maxDay = monthEnd.getDate();
    const daysInMonth = getDaysInMonth(monthStart);

    for (const template of config.templates) {
      const count = randInt(template.count[0], template.count[1]);
      for (let index = 0; index < count; index += 1) {
        const day = monthOffset === 0 ? randInt(1, Math.max(1, maxDay)) : randInt(1, Math.min(daysInMonth, maxDay));
        const merchant = pick(template.merchants);
        const description = pick(template.descriptions);
        const major = roundTo(randInt(template.min, template.max), template.step ?? 10);
        pushTransaction({
          date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), day)),
          type: "expense",
          amountMinor: major * 100,
          categoryId: template.categoryId,
          account: template.account,
          description,
          merchant,
        });
      }
    }

    if (config.usdTemplates) {
      for (const template of config.usdTemplates) {
        const count = randInt(template.count[0], template.count[1]);
        for (let index = 0; index < count; index += 1) {
          const day = monthOffset === 0 ? randInt(1, Math.max(1, maxDay)) : randInt(1, Math.min(daysInMonth, maxDay));
          const merchant = pick(template.merchants);
          pushTransaction({
            date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), day)),
            type: "expense",
            amountMinor: roundTo(randInt(template.min, template.max), 1) * 100,
            currency: "USD",
            categoryId: template.categoryId,
            account: template.account,
            description: pick(template.descriptions),
            merchant,
          });
        }
      }
    }
  }

  // 3. Freelancer income is intentionally irregular: 2–4 client payments a month.
  if (scenarioId === "freelancer") {
    const clients = [
      { merchant: "Northwind Studio", description: "Website redesign milestone" },
      { merchant: "Lumen Labs", description: "Frontend consulting — sprint 2" },
      { merchant: "Harbor & Co.", description: "Dashboard build — invoice paid" },
      { merchant: "Brightline Agency", description: "UI audit and design system" },
      { merchant: "Cedar Finance", description: "Landing page retainer" },
      { merchant: "Vertex Logistics", description: "Mobile app prototype" },
    ];
    for (let monthOffset = -5; monthOffset <= 0; monthOffset += 1) {
      const monthStart = startOfMonth(addMonths(now, monthOffset));
      const maxDay = monthOffset === 0 ? now.getDate() : endOfMonth(monthStart).getDate();
      const payments = randInt(2, 4);
      for (let index = 0; index < payments; index += 1) {
        const client = pick(clients);
        const day = randInt(1, maxDay);
        pushTransaction({
          date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), day)),
          type: "income",
          amountMinor: roundTo(randInt(14000, 62000), 500) * 100,
          categoryId: "cat-freelance",
          account: "bank",
          description: client.description,
          merchant: client.merchant,
          tags: ["client-work"],
        });
      }
      // Monthly USD payout from an overseas client.
      const usdDay = randInt(1, maxDay);
      pushTransaction({
        date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), usdDay)),
        type: "income",
        amountMinor: roundTo(randInt(450, 900), 10) * 100,
        currency: "USD",
        categoryId: "cat-freelance",
        account: "usd",
        description: "Monthly retainer payout",
        merchant: "Overseas client retainer",
        tags: ["client-work"],
      });
    }
  }

  // Student part-time income in a couple of months.
  if (scenarioId === "student") {
    for (const monthOffset of [-3, -1, 0]) {
      const monthStart = startOfMonth(addMonths(now, monthOffset));
      const maxDay = monthOffset === 0 ? now.getDate() : endOfMonth(monthStart).getDate();
      pushTransaction({
        date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), randInt(1, maxDay))),
        type: "income",
        amountMinor: roundTo(randInt(2500, 5200), 100) * 100,
        categoryId: "cat-freelance",
        account: "bank",
        description: pick(["Poster design freelance", "Data entry project", "Tutoring a junior student"]),
        merchant: pick(["Classmate referral", "Design gig", "Private tutoring"]),
      });
    }
  }

  // 4. Transfers between own accounts (never counted as income or spending).
  for (let monthOffset = -5; monthOffset <= 0; monthOffset += 1) {
    const monthStart = startOfMonth(addMonths(now, monthOffset));
    const lastDay = monthOffset === 0 ? now.getDate() : endOfMonth(monthStart).getDate();
    for (const transfer of config.transfers) {
      if (transfer.day > lastDay) continue;
      pushTransaction({
        date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), transfer.day)),
        type: "transfer",
        amountMinor: transfer.amount * 100,
        categoryId: null,
        account: transfer.from,
        transferAccount: transfer.to,
        transferAmountMinor: transfer.amount * 100,
        description: transfer.label,
        merchant: "Own account transfer",
        tags: ["transfer"],
      });
    }
  }

  // 5. Refunds reduce spending in the category they belong to.
  for (const refund of config.refunds) {
    const monthStart = startOfMonth(addMonths(now, -refund.monthsAgo));
    const maxDay = refund.monthsAgo === 0 ? now.getDate() : endOfMonth(monthStart).getDate();
    pushTransaction({
      date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), randInt(8, Math.max(8, maxDay)))),
      type: "refund",
      amountMinor: refund.amount * 100,
      categoryId: refund.categoryId,
      account: refund.account,
      description: refund.description,
      merchant: refund.merchant,
    });
  }

  transactions.sort((a, b) => b.date.localeCompare(a.date));

  // Budgets are calibrated against the generated current-month activity so the
  // demo reliably shows an on-track, a warning, and an exceeded budget.
  const currentMonthStart = toIsoDate(startOfMonth(now));
  const rate = config.usdRate ?? 122.5;
  const toBdt = (minor: number, currency: CurrencyCode) => (currency === "USD" ? Math.round(minor * rate) : minor);
  const currentSpendByCategory = new Map<string | null, number>();
  let currentTotalSpend = 0;
  for (const tx of transactions) {
    if (tx.type !== "expense" && tx.type !== "refund") continue;
    if (tx.date < currentMonthStart || tx.date > today) continue;
    const value = toBdt(tx.amountMinor, tx.currency) * (tx.type === "expense" ? 1 : -1);
    currentSpendByCategory.set(tx.categoryId, (currentSpendByCategory.get(tx.categoryId) ?? 0) + value);
    currentTotalSpend += value;
  }

  const budgets: Budget[] = config.budgets.map((seed, index) => {
    const spent = seed.categoryId ? (currentSpendByCategory.get(seed.categoryId) ?? 0) : currentTotalSpend;
    const wantsExceeded = seed.targetUsage > 1;
    // Limits are derived from real current-month activity so the demo reliably
    // shows warning, on-track, and exceeded budgets. Rows meant to exceed round
    // down; the rest round to the nearest ৳500. With no activity yet, the
    // category's default floor is used.
    let amountMinor: number;
    if (spent <= 0) {
      amountMinor = seed.minLimit * 100;
    } else {
      const rawLimit = Math.ceil(spent / seed.targetUsage);
      amountMinor = wantsExceeded
        ? Math.max(Math.floor(rawLimit / 50_000) * 50_000, 50_000)
        : Math.max(roundTo(rawLimit, 50_000), 50_000);
    }
    return {
      id: `demo-bud-${scenarioId}-${index + 1}`,
      name: seed.name,
      amountMinor,
      currency: "BDT",
      categoryId: seed.categoryId,
      period: "monthly",
      startDate: windowStart,
      endDate: null,
      warningThreshold: 80,
      createdAt: stamp,
      updatedAt: stamp,
    };
  });

  const savingsGoals: SavingsGoal[] = [];
  const savingsContributions: SavingsContribution[] = [];
  for (const seed of config.goals) {
    const goalId = `demo-goal-${scenarioId}-${seed.key}`;
    savingsGoals.push({
      id: goalId,
      name: seed.name,
      targetAmountMinor: seed.target * 100,
      currency: "BDT",
      targetDate: seed.targetMonthsFromNow ? toIsoDate(addMonths(now, seed.targetMonthsFromNow)) : null,
      monthlyContributionMinor: seed.monthly * 100,
      icon: seed.icon,
      color: seed.color,
      notes: "",
      status: "active",
      createdAt: stamp,
      updatedAt: stamp,
    });
    let contributionIndex = 0;
    for (let monthOffset = -seed.startMonthsAgo; monthOffset <= 0; monthOffset += 1) {
      const monthStart = startOfMonth(addMonths(now, monthOffset));
      const day = 2;
      if (monthOffset === 0 && now.getDate() < day) continue;
      contributionIndex += 1;
      savingsContributions.push({
        id: `demo-contrib-${scenarioId}-${seed.key}-${contributionIndex}`,
        goalId,
        amountMinor: seed.monthly * 100,
        currency: "BDT",
        date: toIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth(), day)),
        notes: "Monthly contribution",
        createdAt: stamp,
      });
    }
  }

  const baseRules = createStarterRules(stamp).filter((rule) => rule.id !== "rule-groceries" || scenarioId !== "student");
  const extraRules: CategorizationRule[] = (config.extraRules ?? []).map((rule) => ({
    id: rule.id,
    name: rule.name,
    field: rule.field,
    matchingType: "contains",
    matchingValue: rule.value,
    categoryId: rule.categoryId,
    priority: rule.priority,
    enabled: true,
    createdAt: stamp,
    updatedAt: stamp,
  }));

  const exchangeRates: CurrencyExchangeRate[] = config.usdRate
    ? [
        {
          id: "USD_BDT",
          baseCurrency: "USD",
          targetCurrency: "BDT",
          rate: config.usdRate,
          effectiveDate: toIsoDate(addDays(now, -7)),
          source: "manual",
        },
      ]
    : [];

  const scenarioMeta = DEMO_SCENARIOS.find((item) => item.id === scenarioId);
  const notifications: AppNotification[] = [
    {
      id: `demo-ntf-${scenarioId}-welcome`,
      title: "Demo workspace loaded",
      description: `You are exploring the “${scenarioMeta?.name ?? scenarioId}” scenario. Every account, bill, and transaction here is sample data stored only in this browser.`,
      type: "info",
      read: false,
      createdAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString(),
      relatedHref: "/app/insights",
      dedupeKey: `demo-welcome:${scenarioId}`,
    },
    {
      id: `demo-ntf-${scenarioId}-import`,
      title: "Try a CSV import",
      description: "Download the sample bank statement from the import wizard to see column mapping and duplicate detection in action.",
      type: "info",
      read: true,
      createdAt: new Date(now.getTime() - 26 * 60 * 60 * 1000).toISOString(),
      relatedHref: "/app/transactions?import=1",
      dedupeKey: `demo-import:${scenarioId}`,
    },
  ];

  const reminders: CalendarReminder[] = [
    {
      id: `demo-rem-${scenarioId}-1`,
      title: "Review monthly budget",
      date: toIsoDate(addDays(now, 3)),
      notes: "Check the categories that are close to their limits before the weekend.",
      createdAt: stamp,
    },
  ];

  return {
    accounts,
    categories,
    transactions,
    budgets,
    recurringPayments,
    savingsGoals,
    savingsContributions,
    categorizationRules: [...baseRules, ...extraRules],
    notifications,
    exchangeRates,
    reminders,
  };
}
