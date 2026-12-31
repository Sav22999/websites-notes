package eu.notefox.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;

/** What the interface asks to the system: src/native/plugin.ts */
@CapacitorPlugin(name = "Notefox")
public class NotefoxPlugin extends Plugin {

    private interface Action {
        JSObject run() throws Exception;
    }

    private static final String HANDLED = "eu.notefox.app.handled";

    /** One thread: the writes stay in the order in which the interface asked them */
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Map<String, JSObject> shared = new LinkedHashMap<>();
    private KeyValueDatabase database;
    private Secrets secrets;
    private SubscriptionStore store;

    @Override
    public void load() {
        database = new KeyValueDatabase(getContext());
        secrets = new Secrets(getContext());
        store = new SubscriptionStore(getContext(), () -> notifyListeners("subscription", new JSObject()));
        readShared(getActivity().getIntent());
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
    }

    private void answer(PluginCall call, Action action) {
        worker.execute(() -> {
            try {
                call.resolve(action.run());
            } catch (Exception error) {
                call.reject(String.valueOf(error));
            }
        });
    }

    // Notes and settings

    private static List<String> getList(PluginCall call, String name) throws JSONException {
        JSArray list = call.getArray(name);
        return list == null ? new ArrayList<>() : list.toList();
    }

    @PluginMethod
    public void readValues(PluginCall call) {
        answer(call, () -> {
            JSObject values = new JSObject();
            database.read(getList(call, "keys")).forEach(values::put);
            return new JSObject().put("values", values);
        });
    }

    @PluginMethod
    public void writeValues(PluginCall call) {
        answer(call, () -> {
            Map<String, String> values = new HashMap<>();
            JSObject set = call.getObject("set", new JSObject());
            for (Iterator<String> keys = set.keys(); keys.hasNext();) {
                String key = keys.next();
                values.put(key, set.getString(key));
            }
            database.write(values, getList(call, "remove"));
            return new JSObject();
        });
    }

    // Account

    @PluginMethod
    public void getSecret(PluginCall call) {
        answer(call, () -> {
            String value = secrets.get(call.getString("key", ""));
            return new JSObject().put("value", value == null ? JSObject.NULL : value);
        });
    }

    @PluginMethod
    public void setSecret(PluginCall call) {
        answer(call, () -> {
            secrets.set(call.getString("key", ""), call.getString("value", ""));
            return new JSObject();
        });
    }

    @PluginMethod
    public void removeSecret(PluginCall call) {
        answer(call, () -> {
            secrets.remove(call.getString("key", ""));
            return new JSObject();
        });
    }

    // Share

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (readShared(intent)) notifyListeners("shared", new JSObject());
    }

    private boolean readShared(Intent intent) {
        // The same intent comes back when the system opens the app again
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction()) || intent.getBooleanExtra(HANDLED, false)) return false;
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        intent.putExtra(HANDLED, true);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (text == null && title == null) return false;
        String id = UUID.randomUUID().toString();
        synchronized (shared) {
            shared.put(id, new JSObject().put("id", id).put("title", title == null ? "" : title).put("text", text == null ? "" : text.toString()).put("url", ""));
        }
        return true;
    }

    @PluginMethod
    public void getShared(PluginCall call) {
        synchronized (shared) {
            call.resolve(new JSObject().put("items", new JSArray(shared.values())));
        }
    }

    @PluginMethod
    public void removeShared(PluginCall call) throws JSONException {
        synchronized (shared) {
            for (String id : getList(call, "ids")) shared.remove(id);
        }
        call.resolve();
    }

    /** Only the panel of iPhone needs it: on Android, Share opens the app */
    @PluginMethod
    public void setShareContext(PluginCall call) {
        call.resolve();
    }

    // Subscription

    private void answerSubscription(PluginCall call) {
        store.getStatus(status ->
            call.resolve(
                new JSObject()
                    .put("known", status.isKnown)
                    .put("active", status.isActive)
                    .put("expires", JSObject.NULL)
                    .put("inTrial", false)
                    .put("willRenew", status.willRenew)
                    .put("trialAvailable", status.isTrialAvailable)
                    .put("price", status.price == null ? JSObject.NULL : status.price)
            )
        );
    }

    @PluginMethod
    public void getSubscription(PluginCall call) {
        answerSubscription(call);
    }

    @PluginMethod
    public void buySubscription(PluginCall call) {
        store.buy(getActivity(), result -> call.resolve(new JSObject().put("result", result)));
    }

    /** Google Play always gives the purchases of the account: there is nothing else to restore */
    @PluginMethod
    public void restoreSubscription(PluginCall call) {
        answerSubscription(call);
    }

    @PluginMethod
    public void manageSubscription(PluginCall call) {
        open(call, "https://play.google.com/store/account/subscriptions?sku=" + SubscriptionStore.PRODUCT + "&package=" + getContext().getPackageName());
    }

    // Files

    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "notefox.json"));
        try {
            startActivityForResult(call, intent, "fileChosen");
        } catch (ActivityNotFoundException error) {
            call.reject("No app can save it");
        }
    }

    @ActivityCallback
    private void fileChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        answer(call, () -> {
            Uri source = Uri.parse(call.getString("uri", ""));
            try (
                InputStream input = getContext().getContentResolver().openInputStream(source);
                OutputStream output = getContext().getContentResolver().openOutputStream(target, "wt")
            ) {
                byte[] buffer = new byte[64 * 1024];
                for (int count; (count = input.read(buffer)) > 0;) output.write(buffer, 0, count);
            }
            return new JSObject().put("saved", true);
        });
    }

    // System

    @PluginMethod
    public void openAddress(PluginCall call) {
        String url = call.getString("url", "");
        String scheme = Uri.parse(url).getScheme();
        if (scheme == null || !Arrays.asList("http", "https", "mailto", "tel").contains(scheme.toLowerCase(Locale.ROOT))) {
            call.reject("Address not valid");
            return;
        }
        open(call, url);
    }

    private void open(PluginCall call, String url) {
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException error) {
            call.reject("No app can open it");
        }
    }

    @PluginMethod
    public void getSafariExtension(PluginCall call) {
        call.resolve(new JSObject().put("enabled", JSObject.NULL));
    }

    @PluginMethod
    public void setTheme(PluginCall call) {
        int color = Boolean.TRUE.equals(call.getBoolean("isDark")) ? 0xFF000000 : 0xFFFFFFFF;
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            getBridge().getWebView().setBackgroundColor(color);
            call.resolve();
        });
    }

    @PluginMethod
    public void openSystemSettings(PluginCall call) {
        getActivity().startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null)));
        call.resolve();
    }
}
