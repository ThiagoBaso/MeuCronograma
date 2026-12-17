const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes, createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const cache = path.join(root, '.expo');
const signingDirectory = path.join(root, '.android-signing');
const credentialsFile = path.join(signingDirectory, 'credentials.json');
const keystore = path.join(signingDirectory, 'local-release.jks');
const android = path.join(root, 'android');
const appGradle = path.join(android, 'app', 'build.gradle');
const env = { ...process.env, CI: '1', NODE_ENV: 'production',
  __UNSAFE_EXPO_HOME_DIRECTORY: path.join(os.tmpdir(), 'meucronograma-expo-cache'),
  GRADLE_USER_HOME: path.join(cache, 'android-gradle-cache') };

// Prefer an explicitly configured JDK. Reuse the JDK from local device testing
// when the machine's default Java cannot provide Gradle's Java 17 toolchain.
const cachedJdk = path.join(cache, 'auth-jdk17', 'jdk-17.0.21.1+2');
if (fs.existsSync(cachedJdk)) env.JAVA_HOME = cachedJdk;

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Falha ao executar ${path.basename(command)} (${result.status}).`);
}

fs.mkdirSync(signingDirectory, { recursive: true, mode: 0o700 });
if (process.platform === 'win32') {
  const identity = spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
  const sid = identity.stdout?.match(/S-1-\d+(?:-\d+)+/)?.[0];
  if (!sid) throw new Error('Não foi possível identificar o usuário para proteger a chave de assinatura.');
  run('icacls.exe', [signingDirectory, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`, '/Q']);
  for (const name of fs.readdirSync(signingDirectory)) {
    run('icacls.exe', [path.join(signingDirectory, name), '/inheritance:r', '/grant:r', `*${sid}:F`, '/Q']);
  }
}
let credentials;
if (fs.existsSync(credentialsFile)) {
  credentials = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
  if (!fs.existsSync(keystore)) throw new Error('A chave local de assinatura não foi encontrada. Restaure seu backup antes de gerar outra versão.');
} else {
  if (fs.existsSync(keystore)) throw new Error('A chave local já existe. Restaure o arquivo de credenciais antes de continuar.');
  credentials = { password: randomBytes(32).toString('hex'), alias: 'meucronograma-local-release' };
  env.MC_ANDROID_STORE_PASSWORD = credentials.password;
  const keytool = env.JAVA_HOME ? path.join(env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool') : 'keytool';
  run(keytool, ['-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12',
    '-storepass:env', 'MC_ANDROID_STORE_PASSWORD', '-keypass:env', 'MC_ANDROID_STORE_PASSWORD',
    '-alias', credentials.alias, '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000',
    '-dname', 'CN=MeuCronograma Local Release']);
  fs.writeFileSync(credentialsFile, JSON.stringify(credentials), { mode: 0o600, flag: 'wx' });
}
env.MC_ANDROID_STORE_PASSWORD = credentials.password;
env.MC_ANDROID_KEY_ALIAS = credentials.alias;
env.MC_ANDROID_KEYSTORE = keystore;

const packageFile = path.join(root, 'package.json');
const originalPackage = fs.readFileSync(packageFile);
try {
  run(process.execPath, ['-r', path.join(__dirname, 'prebuild-windows.cjs'),
    require.resolve('expo/bin/cli'), 'prebuild', '--platform', 'android', '--no-install']);
} finally {
  fs.writeFileSync(packageFile, originalPackage);
}

let gradle = fs.readFileSync(appGradle, 'utf8');
if (!gradle.includes('// MeuCronograma local release signing')) {
  gradle = gradle.replace('    signingConfigs {', `    signingConfigs {
        // MeuCronograma local release signing
        localRelease {
            storeFile file(System.getenv('MC_ANDROID_KEYSTORE'))
            storePassword System.getenv('MC_ANDROID_STORE_PASSWORD')
            keyAlias System.getenv('MC_ANDROID_KEY_ALIAS')
            keyPassword System.getenv('MC_ANDROID_STORE_PASSWORD')
        }`);
  const release = /release \{([\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!release.test(gradle)) throw new Error('A configuração padrão de assinatura mudou. Confira android/app/build.gradle.');
  gradle = gradle.replace(release, 'release {$1signingConfig signingConfigs.localRelease');
}
if (!gradle.includes('// MeuCronograma short CMake paths')) {
  const staging = path.join(cache, 'cm').replaceAll('\\', '/').replaceAll("'", "\\'");
  gradle = gradle.replace('    defaultConfig {', `    // MeuCronograma short CMake paths
    externalNativeBuild {
        cmake { buildStagingDirectory file('${staging}') }
    }
    defaultConfig {
        externalNativeBuild {
            cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=245' }
        }`);
}
if (!gradle.includes('signingConfig signingConfigs.localRelease')) throw new Error('Assinatura local não configurada.');
fs.writeFileSync(appGradle, gradle);

const gradleArgs = [':app:assembleRelease', '-PreactNativeArchitectures=arm64-v8a', '--no-daemon', '--console=plain', '--max-workers=2'];
if (process.platform === 'win32') run('cmd.exe', ['/d', '/c', 'gradlew.bat', ...gradleArgs], android);
else run(path.join(android, 'gradlew'), gradleArgs, android);

const version = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.version;
const output = path.join(root, 'dist', 'android', `MeuCronograma-${version}-arm64.apk`);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.copyFileSync(path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'), output);
const checksum = createHash('sha256').update(fs.readFileSync(output)).digest('hex');
fs.writeFileSync(`${output}.sha256`, `${checksum}  ${path.basename(output)}\n`);
console.log(`APK criado em ${output}`);
console.log(`Guarde uma cópia privada de ${signingDirectory} para assinar atualizações.`);
