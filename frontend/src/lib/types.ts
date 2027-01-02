export type UserRole = "CUSTOMER" | "STAFF" | "DRIVER" | "ADMIN";

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
}

export interface AuthResponse {
  token: string;
  refreshToken: string;
  tokenType: string;
  expiresInMinutes: number;
  user: AuthUser;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export interface Branch {
  branchId: number;
  branchName: string;
  code: string;
  city: string;
  address: string;
  latitude: number;
  longitude: number;
  openTime: string;
  closeTime: string;
  active: boolean;
  deliveryEnabled: boolean;
  dineInEnabled: boolean;
  occupancyLevel: "LOW" | "MEDIUM" | "HIGH";
  maxDeliveryRadiusKm: number;
}

export interface MenuItem {
  foodItemId: number;
  sku: string;
  name: string;
  description: string;
  categoryName: string;
  price: number;
  vegetarian: boolean;
  spicy: boolean;
  prepTimeMinutes: number;
  available: boolean;
  imageUrl: string | null;
}

export interface CartItem {
  foodItemId: number;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
}

export interface CartState {
  branchId: number;
  branchName: string;
  items: CartItem[];
}

export interface SavedAddress {
  id: number;
  label: string;
  streetAddress: string;
  subCity: string;
  latitude: number;
  longitude: number;
  defaultAddress: boolean;
}

export interface Profile {
  userId: number;
  fullName: string | null;
  phone: string | null;
}

export interface OrderItem {
  foodItemId: number;
  name: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Order {
  id: number;
  customerUserId: number;
  branchId: number;
  fulfillmentType: "DELIVERY" | "PICKUP";
  status: string;
  paymentStatus: "UNPAID" | "PAID";
  savedAddressId: number | null;
  deliveryStreetAddress: string | null;
  deliverySubCity: string | null;
  deliveryLatitude: number | null;
  deliveryLongitude: number | null;
  subtotal: number;
  deliveryFee: number;
  total: number;
  createdAt: string;
  items: OrderItem[];
}

export interface Payment {
  id: number;
  orderId: number;
  branchId: number;
  fulfillmentType: "DELIVERY" | "PICKUP";
  amount: number;
  method: "CASH" | "SIMULATED";
  provider: string;
  providerReference: string | null;
  checkoutUrl: string | null;
  status: "PENDING" | "PAID" | "FAILED";
}

export interface ToolCallRecord {
  toolName: string;
  arguments: string;
  status: string;
  summary: string;
  durationMs: number;
}

export interface AiQueryResponse {
  question: string;
  answer: string;
  model: string;
  toolCalls: ToolCallRecord[];
  durationMs: number;
}
