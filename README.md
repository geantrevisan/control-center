<div align="center">

# Control Center

**Iluminação RGB, ventoinhas, temperaturas e placa de vídeo das placas-mãe GIGABYTE/AORUS, no Windows, Linux e macOS.**

Uma alternativa aberta e multiplataforma ao GIGABYTE Control Center. Projeto independente, sem vínculo com a GIGABYTE.

[![Release](https://img.shields.io/github/v/release/geantrevisan/control-center?label=vers%C3%A3o&color=ff7626)](https://github.com/geantrevisan/control-center/releases/latest)
[![Build](https://img.shields.io/github/actions/workflow/status/geantrevisan/control-center/build.yml?label=build)](https://github.com/geantrevisan/control-center/actions/workflows/build.yml)
[![Downloads](https://img.shields.io/github/downloads/geantrevisan/control-center/total?label=downloads&color=22c55e)](https://github.com/geantrevisan/control-center/releases)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-0078D4?logo=windows&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-deb%20%7C%20rpm%20%7C%20AppImage-FCC624?logo=linux&logoColor=black)
![macOS](https://img.shields.io/badge/macOS-Intel%20%7C%20Apple%20Silicon-000000?logo=apple&logoColor=white)

[**⬇ Baixar a versão mais recente**](https://github.com/geantrevisan/control-center/releases/latest)

![Painel do Control Center](docs/painel.png)

</div>

## Recursos

- **Painel** com CPU, memória, placa de vídeo, saúde do sistema, temperaturas, ventoinhas, histórico,
  RGB e discos, tudo atualizado em tempo real.
- **Placa de vídeo:** uso, clocks, temperaturas (núcleo, hotspot e memória), VRAM, potência, tensão,
  ventoinha, link PCIe e limitação por temperatura ou energia. Também mostra **erros do driver** dos
  últimos 30 dias: resets (TDR), erros, avisos, falhas de hardware (WHEA) e dumps de travamento.
  AMD (ADL), NVIDIA (NVML) e, no Linux, amdgpu.
- **Iluminação RGB** da placa (controlador ITE "RGB Fusion 2 USB"): estático, respiração, piscar,
  ciclo de cores e desligado, com cor, brilho e velocidade por zona.
- **Ventoinhas:** automático (BIOS), velocidade fixa ou **curva** ligada a qualquer sensor,
  inclusive o hotspot da placa de vídeo. Ao fechar o app, elas voltam para a BIOS.
- **Perfis** para trocar iluminação e ventoinhas de uma vez.
- **Bandeja e inicialização:** abre com o sistema e continua na bandeja ao fechar a janela, mantendo
  as curvas e o monitoramento.
- **Atualização automática** com novidades de cada versão, progresso do download e opção de pular
  uma versão.

## Capturas de tela

| Placa de vídeo | Ventoinhas |
|---|---|
| ![Placa de vídeo](docs/placa-de-video.png) | ![Ventoinhas](docs/ventoinhas.png) |
| **Iluminação RGB** | **Configurações** |
| ![Iluminação RGB](docs/iluminacao.png) | ![Configurações](docs/configuracoes.png) |

<sub>As imagens usam os dados de demonstração do app (`npm run dev`), não leituras reais.</sub>

## Download

Baixe o arquivo do seu sistema na [página da versão mais recente](https://github.com/geantrevisan/control-center/releases/latest):

| Sistema | Arquivo | Observação |
|---|---|---|
| **Windows 10/11** (x64) | `Control.Center_X.Y.Z_x64-setup.exe` | Instalador recomendado |
| | `Control.Center_X.Y.Z_x64_en-US.msi` | Para instalação gerenciada |
| **Debian / Ubuntu / Mint** | `Control.Center_X.Y.Z_amd64.deb` | Já instala a regra udev do RGB |
| **Fedora / openSUSE** | `Control.Center-X.Y.Z-1.x86_64.rpm` | |
| **Outras distros Linux** | `Control.Center_X.Y.Z_amd64.AppImage` | `chmod +x` e execute |
| **macOS** (Intel e Apple Silicon) | `Control.Center_X.Y.Z_universal.dmg` | Universal |

Depois de instalado, o app se atualiza sozinho: ele procura versões novas ao abrir e a cada 6 horas.

### Notas por sistema

<details>
<summary><b>Windows</b></summary>

- O app pede **administrador** ao abrir (UAC), porque o driver das ventoinhas só atende programas
  elevados. Com "Iniciar com o sistema" ligado ele abre por uma tarefa agendada, sem perguntar.
- O controle das ventoinhas usa o [**PawnIO**](https://pawnio.eu/), driver assinado e de código aberto
  (o mesmo do LibreHardwareMonitor e do FanControl). Instale uma vez:
  ```powershell
  winget install namazso.PawnIO
  ```
  Sem ele, o resto do app funciona normalmente.
- O instalador ainda não é assinado. Se o SmartScreen avisar, clique em **Mais informações › Executar
  assim mesmo**.
- Desligue a **Iluminação Dinâmica** do Windows (Configurações › Personalização) e feche o GIGABYTE
  Control Center oficial, senão eles disputam os LEDs com o app. A tela de Iluminação avisa quando isso
  acontece.

</details>

<details>
<summary><b>Linux</b></summary>

Para o RGB sem `sudo` (o `.deb` já faz isso) e para as ventoinhas pelo driver `it87`:

```bash
sudo cp packaging/linux/60-control-center.rules /etc/udev/rules.d/
sudo udevadm control --reload && sudo udevadm trigger
sudo usermod -aG plugdev $USER                    # para escrever nos pwm
sudo modprobe it87 ignore_resource_conflict=1     # chip Super I/O das placas GIGABYTE
```

</details>

<details>
<summary><b>macOS</b></summary>

- O app não é notarizado. Na primeira vez, abra com **clique direito › Abrir**, ou rode:
  ```bash
  xattr -dr com.apple.quarantine "/Applications/Control Center.app"
  ```
- No macOS funcionam o RGB e as informações do sistema (CPU, memória, discos). Ventoinhas, sensores da
  placa e placa de vídeo não estão disponíveis.

</details>

## Suporte por plataforma

| Recurso | Windows | Linux | macOS |
|---|:-:|:-:|:-:|
| Informações do sistema e da placa | ✅ | ✅ | ✅ |
| Carga de CPU, memória e discos | ✅ | ✅ | ✅ |
| Temperaturas da placa (sistema, soquete, VRM) | ✅ | ✅ (it87) | — |
| Placa de vídeo (uso, temperaturas, energia) | ✅ AMD, NVIDIA | ✅ AMD, NVIDIA | — |
| Erros do driver de vídeo | ✅ log de eventos | ✅ journal do kernel | — |
| RPM e controle de ventoinhas | ✅ PawnIO | ✅ it87 | — |
| RGB da placa (USB) | ✅ | ✅ regra udev | ✅ |
| Bandeja e iniciar com o sistema | ✅ | ✅ | ✅ |

Testado na **B760M GAMING WIFI** (Super I/O IT8689E, RGB IT5701) com Radeon RX 9060 XT. Outras placas
GIGABYTE com o mesmo controlador devem funcionar; o mapa de zonas pode precisar de ajuste
(veja [RGB: zonas](#rgb-zonas)).

## Como funciona

```
┌───────────────────────────────┐
│  UI  (React + TypeScript)     │  src/          — Painel, Placa de vídeo, Iluminação, Ventoinhas, Perfis
└──────────────┬────────────────┘
               │ comandos Tauri / eventos "sensors" e "gpus"
┌──────────────┴────────────────┐
│  App  (Tauri 2, Rust)         │  src-tauri/    — estado, laço de 1,5 s (sensores + curvas), bandeja
└──────────────┬────────────────┘
┌──────────────┴────────────────┐
│  cc-core  (Rust, sem UI)      │  crates/cc-core — usado pelo app e pelo CLI `ccctl`
│   rgb/      HID (hidapi)      │   ITE 048D:5702 / 8297 / 5711 ("RGB Fusion 2 USB")
│   sensors/  sysinfo + hwmon   │
│   fan/      curvas + backends │   Linux: hwmon pwm · Windows: PawnIO
│   gpu/      ADL, NVML, amdgpu │   + histórico de erros do driver
│   profile   JSON por usuário  │
└───────────────────────────────┘
```

| GCC oficial | Aqui | Estado |
|---|---|---|
| `GBT_rgbMotherboard_UC` | `cc-core::rgb` | funcionando |
| `MB.CPNT.EZTune.Fan` | `cc-core::fan` | Windows (PawnIO) e Linux (hwmon) |
| Monitor de hardware | `cc-core::sensors`, `cc-core::gpu` | CPU, memória, placa, GPU |
| `MBStorage` | Painel › Armazenamento | uso dos discos |
| `MB.CPNT.EZTune.Overclock` | — | fora do escopo |
| `GBT_MB_Update` (drivers/BIOS) | — | fora do escopo (servidores proprietários) |

### RGB: zonas

O protocolo (`crates/cc-core/src/rgb/fusion2_usb.rs`) segue a estrutura oficial `DataFormat_8297`.

- Na B760M GAMING WIFI só a **zona 6** tem LEDs na própria placa ("LEDs da placa"). As outras são
  conectores e ficam ocultas até você ligar algo nelas. Placas conhecidas ficam em
  `crates/cc-core/src/rgb/layouts.rs`. Para mapear uma placa nova, divida as zonas ao meio com
  `ccctl rgb set <zona> static <cor> --write` até achar quais acendem.
- Na tela de Iluminação dá para renomear e ocultar zonas. O **modo simulação** (Configurações) monta os
  pacotes sem enviar.

### Ventoinhas no Windows

Toda saída alterada é salva antes e restaurada ao voltar para Automático ou ao fechar o app. O módulo
`LpcIO.bin` (LGPL-2.1, PawnIO.Modules 0.2.12) vai junto no instalador. Diagnóstico:
`ccctl superio` (só leitura) e `ccctl superio test <ventoinha> <duty%> [s]` (como administrador).

## Desenvolvimento

Pré-requisitos: Rust (stable) e Node 20+.
Linux: `libwebkit2gtk-4.1-dev librsvg2-dev libudev-dev` (Debian/Ubuntu). macOS: Xcode Command Line Tools.

```bash
npm install
npm run tauri dev        # app completo com recarga automática
npm run dev              # só a interface no navegador, com dados de demonstração
cargo test -p cc-core    # testes do núcleo
npm run tauri build      # instaladores (.exe/.msi, .deb/.rpm/.AppImage, .dmg)
```

Na demonstração do navegador, `?page=gpu` abre uma página direto, `?shot` deixa a tela como nas
capturas acima e `?demo-update` simula uma atualização para ver a janela.

### CLI `ccctl`

```bash
cargo run -p cc-core --bin ccctl -- info
cargo run -p cc-core --bin ccctl -- sensors
cargo run -p cc-core --bin ccctl -- gpu
cargo run -p cc-core --bin ccctl -- gpu errors
cargo run -p cc-core --bin ccctl -- fans
cargo run -p cc-core --bin ccctl -- fan hwmon2/pwm1 60                       # 60 % (ou "auto")
cargo run -p cc-core --bin ccctl -- rgb list
cargo run -p cc-core --bin ccctl -- rgb set all pulse #ff5a00 80 6          # simulação
cargo run -p cc-core --bin ccctl -- rgb set all pulse #ff5a00 80 6 --write  # envia
```

### Configuração

Perfis e preferências ficam em `settings.json`: Windows `%APPDATA%\control-center\`, Linux
`~/.config/control-center/`, macOS `~/Library/Application Support/control-center/`.
Na inicialização o perfil ativo é reaplicado.

### Publicar uma versão

1. Escreva as novidades no topo do [`CHANGELOG.md`](CHANGELOG.md) (`## X.Y.Z — AAAA-MM-DD`).
2. Suba a versão em `Cargo.toml` (workspace), `package.json` e `src-tauri/tauri.conf.json`.
3. Faça commit e crie a tag: `git tag vX.Y.Z && git push origin master vX.Y.Z`.
4. O CI gera os instaladores assinados nos três sistemas e publica a Release com o `latest.json`. O
   texto da Release vem do CHANGELOG, e é ele que aparece na janela de atualização.

Os pacotes são assinados; o app recusa qualquer pacote que não confira com a chave pública em
`tauri.conf.json`. A chave privada fica nos segredos do repositório (`TAURI_SIGNING_PRIVATE_KEY` e
`TAURI_SIGNING_PRIVATE_KEY_PASSWORD`). Se ela se perder, as versões instaladas deixam de aceitar
atualizações e precisam ser reinstaladas na mão.

## Próximos passos

- Serviço do Windows para as curvas continuarem com o app fechado e a janela abrir sem administrador.
- Mapear zonas e sensores de mais placas.
- Efeitos por LED nos conectores ARGB (D_LED1/2).
- Importar perfis do GCC oficial (`usdata2.xml`, `Fan/Profile-*.xml`).
- Assinar o instalador do Windows e notarizar o app do macOS.

## Licença

[MIT](LICENSE). O módulo `src-tauri/resources/LpcIO.bin` é do projeto
[PawnIO.Modules](https://github.com/namazso/PawnIO.Modules), sob LGPL-2.1
(`src-tauri/resources/LpcIO.COPYING.txt`), distribuído sem alterações.
GIGABYTE, AORUS e RGB Fusion são marcas da GIGABYTE Technology; este projeto não é afiliado a ela.
