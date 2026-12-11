/** Dismiss the ordinary daily receipt before testing an unrelated interaction. */
export async function dismissDailyReward(page){
 await page.waitForLoadState('networkidle');
 const dialog=page.locator('[data-daily-reward]');
 try{
  await dialog.waitFor({state:'visible',timeout:2000});
 }catch(error){
  if(error.name==='TimeoutError')return;
  throw error;
 }
 await dialog.locator('.daily-reward-close').click();
 await dialog.waitFor({state:'hidden'});
}
