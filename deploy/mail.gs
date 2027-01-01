/**
 * Campus360: sends the emails of the portal from the Google account that owns this script.
 *
 * 1. Sign in to Google with the office account that should send. Open script.google.com and choose New project.
 * 2. Delete what is there, paste this whole file, and save.
 * 3. Choose the function "setup" at the top and press Run. Google asks for permission to send email: allow it.
 *    The execution log then shows the key. Treat it like a password.
 * 4. Press Deploy, New deployment, and choose the type Web app. Execute as: Me. Who has access: Anyone.
 *    "Anyone" is needed because the server has no Google account. Without the key nobody can send.
 * 5. Copy the Web app URL. It ends in /exec.
 * 6. In Campus360, sign in as the academic office and open Admin, Email, Set up email. Put in the URL and the key.
 * 7. Share this project with nobody. Whoever can edit it can read the key.
 *
 * Never write the key in this file. It stays in the project settings, under Script properties.
 * If somebody else has seen the key, run "newKey" and then step 6 again.
 * After a change in this file: Deploy, Manage deployments, Edit, and choose New version. The URL stays the same.
 */

function setup() {
  var store = PropertiesService.getScriptProperties();
  if (!store.getProperty('KEY')) return newKey();
  console.log('The key is: ' + store.getProperty('KEY'));
  console.log('This account can still email ' + MailApp.getRemainingDailyQuota() + ' people today.');
}

function newKey() {
  PropertiesService.getScriptProperties().setProperty('KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  setup();
}

function doPost(e) {
  return ContentService.createTextOutput(JSON.stringify(handle_(e))).setMimeType(ContentService.MimeType.JSON);
}

// The line at the end of the name keeps this function out of reach from outside.
function handle_(e) {
  var key = PropertiesService.getScriptProperties().getProperty('KEY'), ask;
  try { ask = JSON.parse(e.postData.contents); } catch (x) { return { ok: false, error: 'key' }; }
  if (!key || !ask || ask.key !== key) return { ok: false, error: 'key' };

  var left = MailApp.getRemainingDailyQuota();
  if (ask.check) return { ok: true, left: left };
  if (left < 1) return { ok: false, error: 'limit' };

  // One person for each email, so a list of addresses is refused.
  var to = String(ask.to || '');
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) return { ok: false, error: 'address' };
  try {
    MailApp.sendEmail({ to: to, subject: String(ask.subject || '').slice(0, 200), body: String(ask.text || ''), name: 'Campus360' });
  } catch (x) {
    return { ok: false, error: /invalid (email|recipient|argument)/i.test(String(x)) ? 'address' : 'failed' };
  }
  return { ok: true };
}
