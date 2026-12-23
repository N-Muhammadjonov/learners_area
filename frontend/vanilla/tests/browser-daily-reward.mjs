/** Wait for the ordinary daily reward after the bounded RIWI motion. */
export async function waitForDailyReward(page,{required=false}={}){
 await page.waitForLoadState('networkidle');
 // Network idle does not imply a playing welcome video (or its fallback) ended.
 // The reward controller intentionally waits while a RIWI scene is attached.
 // Keep the motion deadline bounded; a stuck scene must fail the journey.
 await page.locator('[data-riwi-scene]').first().waitFor({state:'detached',timeout:6500});
 const dialog=page.locator('[data-daily-reward]');
 try{
  await dialog.waitFor({state:'visible',timeout:required?15000:2000});
 }catch(error){
  if(!required&&error.name==='TimeoutError')return null;
  throw error;
 }
 return dialog;
}

/** Dismiss the ordinary daily receipt before testing an unrelated interaction. */
export async function dismissDailyReward(page){
 const dialog=await waitForDailyReward(page);
 if(!dialog)return;
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden'});
}
