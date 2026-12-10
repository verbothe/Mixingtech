# Mapa de comandos OSC — Behringer X-Air (XR18/XR16/XR12)

Referência dos endereços OSC que o app usa. Protocolo **OSC sobre UDP**,
porta **10024** (o X32 usa 10023). Valores normalizados **0..1** (a conversão
para dB/Hz é feita na interface — ver `webapp/js/maps.js`).

> Estes endereços seguem a documentação pública da comunidade X32/X-Air. Os
> exatos devem ser **confirmados contra a mesa real** (ver "Validação").

## Identidade e sincronização
| Função | Endereço | Observação |
|---|---|---|
| Identidade da mesa | `/xinfo` | responde `[ip, nome, modelo, firmware]` |
| Status | `/status` | alternativo em algumas versões |
| Assinar atualizações | `/xremote` | **renovar a cada ~8 s** (expira em ~10 s) |
| Consultar um valor | enviar o endereço **sem argumentos** | a mesa responde com o valor atual |

## Canais de entrada (`/ch/01` .. `/ch/16`)
| Função | Endereço | Tipo |
|---|---|---|
| Fader | `/ch/01/mix/fader` | float 0..1 |
| Mute (on=1) | `/ch/01/mix/on` | int 0/1 |
| Pan | `/ch/01/mix/pan` | float (0.5=centro) |
| Nome | `/ch/01/config/name` | string |
| Cor | `/ch/01/config/color` | int |
| Low-cut on | `/ch/01/preamp/hpon` | int 0/1 |
| Low-cut freq | `/ch/01/preamp/hpf` | float |
| EQ on | `/ch/01/eq/on` | int 0/1 |
| EQ banda b (1..4) | `/ch/01/eq/b/{type,f,g,q}` | type:int, resto float |
| Gate | `/ch/01/gate/{on,thr,range,attack,release}` | on:int |
| Compressor | `/ch/01/dyn/{on,thr,ratio,attack,release}` | on/ratio:int |
| Send para bus N | `/ch/01/mix/0N/level` | float 0..1 |
| Send on/off | `/ch/01/mix/0N/on` | int 0/1 |

## Buses / monitores (`/bus/01` .. `/bus/06`)
| Função | Endereço | Tipo |
|---|---|---|
| Fader do bus | `/bus/01/mix/fader` | float |
| On | `/bus/01/mix/on` | int |
| Nome | `/bus/01/config/name` | string |

## Main LR
| Função | Endereço |
|---|---|
| Fader | `/lr/mix/fader` |
| On | `/lr/mix/on` |

## Medidores (meters)
- Assinatura via `/meters` com argumento string (ex.: `"/meters/0"`), renovável.
- Chegam como **blob binário** (int32 contagem + int16 por canal). O decodificador
  está em `bridge/bridge.js` (`_decodeMeters`) — **formato a confirmar na mesa**.
- O **RTA** (espectro) do X-Air também vem por um endpoint de meters; no modo
  offline o RTA é gerado pelo simulador do navegador (`webapp/js/dsp.js`).

## Validação (quando houver mesa)
1. Rode `tools/xair_spike.py <IP>` para provar conexão, leitura e escrita.
2. Confira cada endereço acima (consulta sem argumentos deve devolver valor).
3. Meça latência de fader e a taxa/forma dos meters e do RTA.
4. Ajuste `_decodeMeters` e os mapeamentos de `maps.js` conforme o observado.
