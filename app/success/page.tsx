import { Shell } from "@/components/Shell";
import { OrderStatusView } from "@/components/OrderStatusView";

/**
 * Verified order status. Reaching this URL is never treated as proof of payment: the page asks the server for the order's
 * status with a capability token that checkout stored in this browser tab, and shows download buttons only when the server
 * reports the payment as confirmed and the files as ready.
 */
export default function Page() {
  return (
    <Shell>
      <OrderStatusView />
    </Shell>
  );
}