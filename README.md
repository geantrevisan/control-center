# Control Center

Uma alternativa multiplataforma (Windows, Linux e macOS) ao GIGABYTE Control Center para placas-mãe
GIGABYTE/AORUS: iluminação RGB, ventoinhas, sensores e informações do sistema. É um projeto independente,
sem vínculo com a GIGABYTE.

## Arquitetura

```
┌───────────────────────────────┐
│  UI  (React + TypeScript)     │  src/          — Painel, Iluminação, Ventoinhas, Configurações
└──────────────┬────────────────┘
               │ comandos Tauri / evento "sensors"
┌──────────────┴────────────────┐
│  App  (Tauri 2, Rust)         │  src-tauri/    — estado, laço de 1,5 s (sensores + curvas), perfis
└──────────────┬────────────────┘
┌──────────────┴────────────────┐
│  cc-core  (Rust, sem UI)      │  crates/cc-core — usado pelo app e pelo CLI `ccctl`
│   rgb/      HID (hidapi)      │   ITE 048D:5702 / 8297 / 5711 ("RGB Fusion 2 USB")
│   sensors/  sysinfo + hwmon   │
│   fan/      curvas + backends │   Linux: hwmon pwm · Windows: PawnIO · macOS: n/d
│   profile   JSON por usuário  │
└───────────────────────────────┘
```

Equivalência com os módulos do GCC oficial:

| GCC oficial                      | Aqui                    | Estado |
|----------------------------------|-------------------------|--------|
| `GBT_rgbMotherboard_UC`          | `cc-core::rgb`          | funcionando (validado na B760M GAMING WIFI) |
| `MB.CPNT.EZTune.Fan`             | `cc-core::fan`          | Linux (hwmon) e Windows (PawnIO)       |
| `MBStorage` (Storage)            | Painel → Armazenamento  | uso dos discos |
| Monitor de hardware              | `cc-core::sensors`      | CPU, memória, temperaturas, RPM, tensões |
| `MB.CPNT.EZTune.Overclock`       | —                       | fora do escopo por enquanto |
| `GBT_MB_Update` (drivers/BIOS)   | —                       | fora do escopo (servidores proprietários) |

## Suporte por plataforma

| Recurso              | Windows | Linux | macOS |
|----------------------|:------:|:-----:|:-----:|
| Informações do sistema / placa | ✅ | ✅ | ✅ |
| Carga de CPU / memória / discos | ✅ | ✅ | ✅ |
| Temperaturas         | parcial¹ | ✅ | ✅ |
| RPM e tensões da placa | ✅² | ✅ (it87) | — |
| Controle de ventoinhas | ✅² | ✅ (it87) | — |
| RGB da placa (USB)   | ✅ | ✅ (regra udev) | ✅ |

¹ O Windows não expõe os sensores da placa sem driver de kernel.
² Pelo [PawnIO](https://pawnio.eu/), driver assinado e de código aberto (o mesmo do LibreHardwareMonitor
e do FanControl). Instale-o uma vez (`winget install namazso.PawnIO`). O app pede administrador ao abrir,
porque o PawnIO só aceita programas elevados. O módulo `LpcIO.bin` (LGPL-2.1, PawnIO.Modules 0.2.12) vai
junto no instalador. Testado na B760M GAMING WIFI (IT8689E): leitura, modo manual e devolução ao BIOS.
Toda saída alterada é salva antes e restaurada exatamente ao voltar para Automático ou ao fechar o app.
Diagnóstico: `ccctl superio` (só leitura) e `ccctl superio test <ventoinha> <duty%> [s]` (como admin).

## RGB: validação e zonas

O protocolo do controlador ITE (`crates/cc-core/src/rgb/fusion2_usb.rs`) segue a estrutura oficial
`DataFormat_8297` e foi **testado na B760M GAMING WIFI** (chip IT5701, firmware 3.5.7.0).

- **Zonas:** nessa placa só a **zona 6** (a primeira fita digital) tem LEDs na própria placa
  (“LEDs da placa”). As outras zonas são conectores e ficam ocultas até você ligar algo nelas.
  Placas conhecidas ficam em `crates/cc-core/src/rgb/layouts.rs`. Para mapear uma placa nova, com a
  Iluminação Dinâmica desligada, divida as zonas ao meio com
  `ccctl rgb set <zona> static <cor> --write` até achar quais acendem.
- **Desligar** é estático, preto, com brilho máximo, igual ao software oficial. O efeito `0` mostra a
  cor guardada.
- **Iluminação Dinâmica do Windows:** enquanto ela está ligada, o `GBT_DL_LIB` da GIGABYTE controla
  os LEDs LED a LED e reaplica a cor de destaque do Windows. O app manda `CC 32 00` para sair desse
  modo, mas ela volta a assumir. Desligue em Configurações > Personalização > Iluminação dinâmica.
  A tela de Iluminação avisa quando detecta isso, e também quando o GCC oficial está aberto.
- Na tela de Iluminação dá para renomear uma zona (clique no nome) e ocultar ou mostrar zonas. O
  **modo simulação** (Configurações) monta os pacotes sem enviar.

## Desenvolvimento

Pré-requisitos: Rust (stable), Node 20+.
Linux: `libwebkit2gtk-4.1-dev librsvg2-dev libudev-dev` (Debian/Ubuntu). macOS: Xcode Command Line Tools.

```bash
npm install
npm run tauri dev        # app completo com recarga automática
npm run dev              # só a UI no navegador, com dados de demonstração
cargo test -p cc-core    # testes do núcleo
npm run tauri build      # instaladores (.msi/.exe, .deb/.rpm/.AppImage, .dmg)
```

O CI (`.github/workflows/build.yml`) compila e empacota nos três sistemas a cada push. Com uma tag `v*`
ele cria um rascunho de release.

### CLI `ccctl`

```bash
cargo run -p cc-core --bin ccctl -- info
cargo run -p cc-core --bin ccctl -- sensors
cargo run -p cc-core --bin ccctl -- fans
cargo run -p cc-core --bin ccctl -- fan hwmon2/pwm1 60        # 60 %  (ou "auto")
cargo run -p cc-core --bin ccctl -- rgb list
cargo run -p cc-core --bin ccctl -- rgb set all pulse #ff5a00 80 6          # simulação
cargo run -p cc-core --bin ccctl -- rgb set all pulse #ff5a00 80 6 --write  # envia
```

### Linux: permissões e driver

```bash
sudo cp packaging/linux/60-control-center.rules /etc/udev/rules.d/
sudo udevadm control --reload && sudo udevadm trigger
sudo usermod -aG plugdev $USER                    # para escrever nos pwm
sudo modprobe it87 ignore_resource_conflict=1     # chip Super I/O das placas GIGABYTE
```

O pacote `.deb` já instala a regra udev.

## Configuração

Perfis e preferências ficam em `settings.json`:
Windows `%APPDATA%\control-center\`, Linux `~/.config/control-center/`,
macOS `~/Library/Application Support/control-center/`.
Na inicialização o perfil ativo é reaplicado. Ao fechar o app, as ventoinhas voltam para o controle da BIOS.

## Atualizações e versões

O app procura versões novas ao abrir (e em Configurações > Procurar atualizações), consultando
`releases/latest/download/latest.json` deste repositório. Os pacotes são assinados; o app recusa
qualquer pacote que não confira com a chave pública em `tauri.conf.json`.

Para publicar uma versão:
1. Suba a versão em `Cargo.toml` (workspace), `package.json` e `src-tauri/tauri.conf.json`.
2. Faça commit e crie a tag: `git tag v0.3.0 && git push origin master v0.3.0`.
3. O CI gera os instaladores assinados e publica a Release com o `latest.json`.

A chave privada fica nos segredos do repositório (`TAURI_SIGNING_PRIVATE_KEY` e
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`). Se ela se perder, as versões instaladas não aceitam mais
atualizações e precisam ser reinstaladas na mão com uma chave nova.

## Próximos passos

- Serviço do Windows para as curvas continuarem com o app fechado e a janela sem administrador.
- Nomes reais dos conectores (CPU_FAN, SYS_FAN…) e dos sensores de temperatura por placa.
- Mapear zonas de mais placas em `layouts.rs`.
- Efeitos por LED nos conectores ARGB (D_LED1/2).
- Importar perfis do GCC oficial (`usdata2.xml`, `Fan/Profile-*.xml`).
- Ícone na bandeja e início com o sistema.

## Licença

[MIT](LICENSE). O módulo `src-tauri/resources/LpcIO.bin` é do projeto
[PawnIO.Modules](https://github.com/namazso/PawnIO.Modules), sob LGPL-2.1
(`src-tauri/resources/LpcIO.COPYING.txt`), distribuído sem alterações.
GIGABYTE, AORUS e RGB Fusion são marcas da GIGABYTE Technology; este projeto não é afiliado a ela.
