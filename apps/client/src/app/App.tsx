import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router';
import { AppLayout } from '../components/layout/AppLayout';
import { Container } from '../components/layout/Container';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { AuthPage } from '../pages/AuthPage';
import { BookPage } from '../pages/BookPage';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { LibraryPage } from '../pages/LibraryPage';
import { OrderPage, OrdersPage } from '../pages/OrdersPage';
import { Providers } from './providers';

export function App() {
  return (
    <Providers>
      <BrowserRouter>
        <Routes>
          <Route
            element={
              <AppLayout>
                <Outlet />
              </AppLayout>
            }
          >
            <Route index element={<Navigate to="/books" replace />} />
            <Route path="books" element={<LibraryPage />} />
            <Route path="books/:bookId" element={<BookPage />} />
            <Route path="login" element={<AuthPage key="login" />} />
            <Route
              path="register"
              element={<AuthPage key="register" registerAccount />}
            />
            <Route path="cart" element={<CartPage />} />
            <Route element={<ProtectedRoute />}>
              <Route path="checkout" element={<CheckoutPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/:orderId" element={<OrderPage />} />
            </Route>
            <Route
              path="*"
              element={
                <Container className="py-10">
                  <h1 className="font-heading text-section">Page not found</h1>
                  <a
                    className="mt-4 inline-block text-brand underline"
                    href="/books"
                  >
                    Browse the catalog
                  </a>
                </Container>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </Providers>
  );
}
