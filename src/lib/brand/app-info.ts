// App identity — single source for version/platform strings (About page).
import pkg from '../../../package.json'

export const APP_NAME = 'Luma'
export const APP_VERSION = pkg.version as string
