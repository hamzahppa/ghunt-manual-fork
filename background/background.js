// Constants (inlined from constants.js)
const START_LOGIN_URL = "https://accounts.google.com/o/android/auth?hl=en";
const LOGIN_FORM_URL = "https://accounts.google.com/ServiceLogin*";
const MULTI_LOGIN_FORM_URL = "https://accounts.google.com/AccountChooser/signinchooser*";
const ENDPOINT_URL = "https://accounts.google.com/o/oauth2/programmatic_auth?client_id=1070009224336-sdh77n7uot3oc99ais00jmuft6sk2fg9.apps.googleusercontent.com&scope=https://www.google.com/accounts/OAuthLogin&access_type=offline&set_oauth_token_cookie=true";
const CONNECTED_URL_PATTERN = "https://accounts.google.com/o/oauth2/programmatic_auth*";
const CONNECTED_LOCAL_PAGE = "pages/connected.html";

// Utils functions (inlined from utils.js)
async function sendCookies(cookies) {
    var exit = false;
    var res = await fetch("http://127.0.0.1:60067/ghunt_ping").then(function(res) {
        if (!res.text == "ghunt_pong") {
            exit = true;
        }
    }, function(e) {
        exit = true;
    });
    if (exit) {
        return false;
    }

    exit = false;
    res = await fetch("http://127.0.0.1:60067/ghunt_feed", {
        method: "POST",
        body: cookies
    }).then(function(res) {
        if (!res.text == "ghunt_received_ok") {
            exit = true;
        }
    }, function(e) {
        exit = true;
    });
    if (exit) {
        return false;
    }

    return true;
}

function encodeCookies(cookies) {
    let oauth_token = cookies["oauth_token"];
    delete cookies["oauth_token"];
    cookies = {"cookies": cookies, "oauth_token": oauth_token};
    let encoded = btoa(JSON.stringify(cookies));
    return encoded;
}

async function checkSession(response) {
    if (!response) {
        response = await fetch(ENDPOINT_URL, {"redirect": "manual"});
    }

    var raw_cookies = await chrome.cookies.getAll({"domain":"google.com"});

    var wanted = ["SID", "SSID", "APISID", "SAPISID", "HSID", "LSID", "__Secure-3PSID", "oauth_token"];

    var ghunt_cookies = raw_cookies.filter(function(obj) {return wanted.includes(obj.name)});
    ghunt_cookies = Object.fromEntries(ghunt_cookies.map(x => [x.name, x.value]));

    if (Object.keys(ghunt_cookies).length >= wanted.length && (response.statusCode == 200 || response.ok)) {
        console.log("Connected ! Putting data in storage...");
        await chrome.storage.local.set({"ghunt": {
            "cookies": ghunt_cookies,
            "ready": true
        }});
        return {"is_connected": true, "ghunt_cookies": ghunt_cookies};
    }
    return {"is_connected": false};
}

// Main functions
async function isConnected(response) {
    console.log("Connected url pattern detected, checking...");
    var auth_data = await checkSession(response);
    if (auth_data.is_connected) {
        var tabs = await chrome.tabs.query({"url": CONNECTED_URL_PATTERN});
        if (tabs.length > 0) {
            var target_tab = tabs[0];
            await chrome.tabs.update(target_tab.id, {"active": true, "url": "../"+CONNECTED_LOCAL_PAGE});
        }
    }
}

async function customizeLogin(details) {
    console.log("Form detected, customizing Google login...");
    let filter = chrome.webRequest.filterResponseData(details.requestId);
    let decoder = new TextDecoder("utf-8");
    let encoder = new TextEncoder();

    let data = [];
    filter.ondata = event => {
        data.push(event.data);
    };

    filter.onstop = event => {
        let str = "";
        for (let buffer of data) {
            str += decoder.decode(buffer, {stream: true});
        }
        str += decoder.decode(); // end-of-stream

        // Injecting cool things
        try {
            let logo_match = /<div id=\"logo\".*?<svg .*?<\/svg><\/div><\/div>/i.exec(str)[0];
            let parser = new DOMParser();
            let node = parser.parseFromString(logo_match, 'text/html');
            node.getElementById("logo").getElementsByTagName("svg")[0].parentElement.innerHTML = "<img src=\"https://files.catbox.moe/171jq5.png\" style=\"width: 70px; margin-top: -10px;\">";
            let new_substr = node.documentElement.innerHTML;
            str = str.replace(logo_match, new_substr);

            let sub_match = /id=\"headingSubtext\".*?<span .*?>Use your Google Account<\/span>/i.exec(str)[0];
            str = str.replace(sub_match, sub_match.replace("Use your Google Account", "🦖 Connect your Google Account"));
        } catch (error) {
            console.log("GHunt error while customizing login :", error);
        }

        filter.write(encoder.encode(str));
        filter.close();
    };
}

// Registering listeners
chrome.webRequest.onBeforeRequest.addListener(
    customizeLogin,
    {urls: [LOGIN_FORM_URL, MULTI_LOGIN_FORM_URL], types: ["main_frame"]},
    ["blocking"]
);

chrome.webRequest.onCompleted.addListener(
    isConnected,
    {urls: [CONNECTED_URL_PATTERN]}
);