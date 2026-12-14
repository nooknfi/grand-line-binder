# Turning on accounts for Grand Line Binder

You do this **once**, as the app's owner. After that, anyone who installs the app just taps
"Create a free account" and types an email and password.

Accounts and the saved binders live in **Firebase**, Google's free service for app sign-in and
storage. The free plan is enough for a hobby app with plenty of users.

## 1. Create the Firebase project (about 5 minutes)
1. Go to https://console.firebase.google.com and sign in with any Google account.
2. Click **Create a project** (or **Add project**). Name it `grand-line-binder`. Google Analytics is optional; you can turn it off.

## 2. Turn on email sign-in
1. In the left menu: **Build → Authentication → Get started**.
2. Open the **Sign-in method** tab, choose **Email/Password**, switch on the first toggle, and click **Save**.

## 3. Create the database
1. In the left menu: **Build → Firestore Database → Create database**.
2. Pick a location near you (for Texas/Chicago, a `us-central` location is fine) and choose **production mode**.
3. Open the **Rules** tab, replace everything with the rules below, and click **Publish**.
   These rules mean each person can only read and change their own binder.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /binders/{uid} {
      allow read, write, delete: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## 4. Get the two values the app needs
1. Click the **gear icon → Project settings**.
2. Under **Your apps**, click the **web icon `</>`**, name it `Grand Line Binder`, and click **Register app**
   (skip Firebase Hosting for now).
3. You'll see a block of code containing `apiKey: "..."` and `projectId: "..."`. Copy those two values.

These two values are safe to put in an app. They identify your project; they are not passwords.
The rules in step 3 are what protect people's data.

## 5. Put them in the app
Open `index.html` (and `app/src/main/assets/index.html` for the Android app) and find this line near the top of the script:

```
const FIREBASE={apiKey:'',projectId:''};
```

Fill in your values, for example:

```
const FIREBASE={apiKey:'AIzaSy...your key...',projectId:'grand-line-binder-1a2b3'};
```

Or send the two values to Claude and it will do this and rebuild the app for you.

## Optional
- **Password reset email:** Authentication → Templates lets you change the sender name to "Grand Line Binder".
- **Sharing the web page:** Firebase Hosting (Build → Hosting) or GitHub Pages can host `index.html` for free at a public web address.
- **Sharing the Android app:** send people the APK file, or publish it on Google Play (Google charges a one-time developer fee).
