package eu.notefox.app;

import android.app.Activity;
import android.content.Context;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClient.ProductType;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import java.util.Collections;
import java.util.List;
import java.util.function.Consumer;

/** The subscription of Google Play. Google gives only the purchases which are valid now, without the date of expiry. */
final class SubscriptionStore {

    static final String PRODUCT = "eu.notefox.yearly";

    static final class Status {
        /** false: Google Play did not answer */
        boolean isKnown;
        boolean isActive;
        boolean willRenew;
        boolean isTrialAvailable;
        String price;
    }

    private final BillingClient client;
    private final Runnable onChange;
    private ProductDetails product;
    private Consumer<String> purchase;

    SubscriptionStore(Context context, Runnable onChange) {
        this.onChange = onChange;
        client = BillingClient.newBuilder(context)
            .setListener(this::onPurchases)
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .enableAutoServiceReconnection()
            .build();
    }

    private void connect(Consumer<Boolean> then) {
        if (client.isReady()) {
            then.accept(true);
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            private boolean isAnswered = false;

            private void answer(boolean isConnected) {
                if (isAnswered) return;
                isAnswered = true;
                then.accept(isConnected);
            }

            @Override
            public void onBillingSetupFinished(BillingResult result) {
                answer(result.getResponseCode() == BillingResponseCode.OK);
            }

            @Override
            public void onBillingServiceDisconnected() {
                answer(false);
            }
        });
    }

    void getStatus(Consumer<Status> then) {
        Status status = new Status();
        connect(isConnected -> {
            if (!isConnected) {
                then.accept(status);
                return;
            }
            client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(ProductType.SUBS).build(), (result, purchases) -> {
                status.isKnown = result.getResponseCode() == BillingResponseCode.OK;
                for (Purchase item : purchases) {
                    if (!item.getProducts().contains(PRODUCT) || item.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                    status.isActive = true;
                    status.willRenew = item.isAutoRenewing();
                    acknowledge(item);
                }
                loadProduct(() -> {
                    ProductDetails.SubscriptionOfferDetails offer = getOffer();
                    if (offer != null) {
                        List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
                        status.isTrialAvailable = phases.get(0).getPriceAmountMicros() == 0;
                        status.price = phases.get(phases.size() - 1).getFormattedPrice();
                    }
                    then.accept(status);
                });
            });
        });
    }

    private void loadProduct(Runnable then) {
        QueryProductDetailsParams.Product request = QueryProductDetailsParams.Product.newBuilder().setProductId(PRODUCT).setProductType(ProductType.SUBS).build();
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(request)).build(), (result, answer) -> {
            // The offers change when the trial has been used, so they are always asked again
            if (!answer.getProductDetailsList().isEmpty()) product = answer.getProductDetailsList().get(0);
            then.run();
        });
    }

    /** The one with the free trial, when Google Play still offers it to this account */
    private ProductDetails.SubscriptionOfferDetails getOffer() {
        List<ProductDetails.SubscriptionOfferDetails> offers = product == null ? null : product.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return null;
        for (ProductDetails.SubscriptionOfferDetails offer : offers) {
            if (offer.getPricingPhases().getPricingPhaseList().get(0).getPriceAmountMicros() == 0) return offer;
        }
        return offers.get(0);
    }

    void buy(Activity activity, Consumer<String> then) {
        connect(isConnected -> loadProduct(() -> {
            ProductDetails.SubscriptionOfferDetails offer = getOffer();
            if (!isConnected || offer == null) {
                then.accept("failed");
                return;
            }
            BillingFlowParams.ProductDetailsParams item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product).setOfferToken(offer.getOfferToken()).build();
            activity.runOnUiThread(() -> {
                purchase = then;
                BillingResult result = client.launchBillingFlow(activity, BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(item)).build());
                if (result.getResponseCode() != BillingResponseCode.OK) finish("failed");
            });
        }));
    }

    private void finish(String result) {
        Consumer<String> then = purchase;
        purchase = null;
        if (then != null) then.accept(result);
    }

    private void onPurchases(BillingResult result, List<Purchase> purchases) {
        switch (result.getResponseCode()) {
            case BillingResponseCode.OK -> {
                boolean isPending = purchases != null && purchases.stream().anyMatch(item -> item.getPurchaseState() == Purchase.PurchaseState.PENDING);
                if (purchases != null) purchases.forEach(this::acknowledge);
                finish(isPending ? "pending" : "bought");
                onChange.run();
            }
            case BillingResponseCode.USER_CANCELED -> finish("cancelled");
            case BillingResponseCode.ITEM_ALREADY_OWNED -> finish("bought");
            default -> finish("failed");
        }
    }

    /** Google gives the money back after three days when the app does not confirm the purchase */
    private void acknowledge(Purchase item) {
        if (item.getPurchaseState() != Purchase.PurchaseState.PURCHASED || item.isAcknowledged()) return;
        client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(item.getPurchaseToken()).build(), result -> {});
    }
}
