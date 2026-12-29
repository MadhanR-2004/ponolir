import { zSettingsPatch } from '@/api/zod.gen';

/** The API describes only changes to the settings. These two are also never allowed to be empty. */
export const zSettingsIn = zSettingsPatch.required({ storeName: true, companyName: true });
