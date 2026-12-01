import { Branch, Category, Product, Order, UserProfile, Courier, AuditLog, InventoryMovement, Client, StaffMember, PaymentRecord, Promotion, PriceType } from '../types';

export const INITIAL_PRICE_TYPES: PriceType[] = [];

export const INITIAL_CLIENTS: Client[] = [];

export const INITIAL_STAFF: StaffMember[] = [
  {
    id: 'st_admin_1',
    name: 'Bosh Administrator',
    role: 'super_admin',
    phone: '',
    email: 'admin@ndgroup.uz',
    login: 'admin',
    branchName: 'Asosiy ombor',
    status: 'active',
    joinedDate: new Date().toISOString().split('T')[0],
  },
];

export const INITIAL_PAYMENTS: PaymentRecord[] = [];

export const INITIAL_PROMOTIONS: Promotion[] = [];

export const INITIAL_BRANCHES: Branch[] = [];

export const INITIAL_CATEGORIES: Category[] = [];

export const INITIAL_PRODUCTS: Product[] = [];

export const INITIAL_COURIERS: Courier[] = [];

export const INITIAL_ORDERS: Order[] = [];

export const INITIAL_USER: UserProfile = {
  id: 'usr_cust_1',
  telegramId: '',
  name: 'Mijoz',
  phone: '',
  role: 'customer',
  loyaltyPoints: 0,
  cashbackBalance: 0,
  totalOrders: 0,
  totalSpent: 0,
  vipTier: 'Bronze',
  referralCode: '',
  joinedDate: new Date().toISOString().split('T')[0],
};

export const INITIAL_AUDIT_LOGS: AuditLog[] = [];

export const INITIAL_INVENTORY_MOVEMENTS: InventoryMovement[] = [];
