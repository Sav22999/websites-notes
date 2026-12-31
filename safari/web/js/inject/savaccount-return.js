/**
 * Safari only (declared by safari/scripts/make-manifest.py), in the page of notefox.eu where
 * SavAccount comes back to: it gives the address to the settings, which complete the sign-in
 * (js/savaccount.js).
 *
 * Safari hides the address of a tab until the person allows the extension on that website, and
 * chrome.permissions.request() asks nothing (but answers "true") for a website which is only
 * covered by "<all_urls>". Declaring this script for the page makes that request really ask;
 * if the access is given later, Safari runs the script in the page already open.
 */
chrome.runtime.sendMessage({"savaccount-return": location.href}).catch(() => {
    //the settings are not open: this sign-in was not started by the extension
});
