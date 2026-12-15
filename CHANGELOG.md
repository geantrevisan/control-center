# Novidades

<!--
Uma seção por versão, a mais nova primeiro, no formato "## X.Y.Z — AAAA-MM-DD".
O CI usa a seção da tag como texto da release (e do aviso de atualização), e o
app mostra a seção da versão instalada em "Novidades".
-->

## 0.2.4 — 2026-12-15

- **Janela de atualização nova:** mostra as novidades da versão, o progresso do download em MB e
  tem **Pular esta versão**. Com o app aberto na bandeja, ele procura versões
  novas a cada 6 horas.
- **Novidades** depois de atualizar: o app mostra o que mudou na versão instalada (também em
  Configurações › Atualizações).

## 0.2.3 — 2026-12-15

- **Placa de vídeo:** nova página com uso, clocks, temperaturas (núcleo, hotspot e memória), VRAM,
  potência, tensão, ventoinha, link PCIe e limitação por temperatura ou energia, com histórico.
- **Erros e estabilidade:** resets do driver de vídeo, erros e avisos do driver, erros de hardware
  (WHEA) e travamentos da GPU nos últimos 30 dias.
- Card da GPU no painel, linha GPU no gráfico e alertas da GPU na saúde do sistema.
- As temperaturas da GPU podem comandar a curva de uma ventoinha do gabinete.
- AMD no Windows (ADL) e no Linux (amdgpu); NVIDIA no Windows e no Linux (NVML).

## 0.2.2 — 2026-12-14

- **Interface nova:** tema escuro, painel com medidores, histórico, saúde do sistema e cards de
  temperatura, ventoinhas, armazenamento e RGB.
- **Perfis:** criar, renomear, duplicar, excluir e ativar.
- **Bandeja e inicialização:** o app inicia com o sistema e, ao fechar, continua na bandeja com as
  curvas das ventoinhas ativas.
- Sensores da placa com nome: sistema, chipset, soquete da CPU, PCIe x16 e VRM.

## 0.2.1 — 2026-12-14

- Versão de teste da atualização automática.

## 0.2.0 — 2026-12-14

- **Atualização automática** pelas releases do GitHub, com pacotes assinados.
- **Ventoinhas no Windows** pelo driver PawnIO (chip ITE IT8689E): automático, fixo e curva.
- RGB: Desligado funciona e a zona dos LEDs da placa foi corrigida; aviso quando a Iluminação
  Dinâmica do Windows está ligada.
