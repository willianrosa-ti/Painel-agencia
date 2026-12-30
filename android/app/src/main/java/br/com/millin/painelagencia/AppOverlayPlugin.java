package br.com.millin.painelagencia;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

// Balão de voltar ao painel: uma bola preta com a moto branca e um "x".
// - Só aparece com o painel fora da tela (dentro do app ele não tem função).
// - Fechado no "x", volta quando a pessoa entra no painel e sai para outro app de novo.
// - Fica onde foi arrastado; volta ao lugar de origem quando o app é fechado e aberto de novo.
// Também mostra o aviso comum do sistema quando chega mensagem no WhatsApp da agência com o painel fora da tela.
@CapacitorPlugin(
    name = "AppOverlay",
    permissions = { @Permission(alias = "notificacoes", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class AppOverlayPlugin extends Plugin {
    private static final String CANAL_MENSAGENS = "mensagens_whatsapp";
    private static final String EXTRA_ROTA = "milLinRota";
    private static final int PRIMEIRO_AVISO = 7000;
    private static final int SEM_LUGAR = Integer.MIN_VALUE;
    private static WindowManager windowManager;
    private static View overlayView;
    private static WindowManager.LayoutParams overlayParams;
    private static Context contextoDoApp;
    private static boolean balaoPedido;
    private static boolean balaoFechado;
    private static boolean telaVisivel = true;
    private static boolean arrastando;
    private static int balaoX = SEM_LUGAR;
    private static int balaoY = SEM_LUGAR;
    private static int initialX;
    private static int initialY;
    private static float initialTouchX;
    private static float initialTouchY;

    // O app foi aberto (tela criada do zero): o balão recomeça no lugar de origem.
    @Override
    public void load() {
        contextoDoApp = getContext().getApplicationContext();
        balaoFechado = false;
        balaoX = SEM_LUGAR;
        balaoY = SEM_LUGAR;
        telaVisivel = true;
        getActivity().runOnUiThread(AppOverlayPlugin::esconderOverlay);
        // Aberto pelo toque num aviso de mensagem: o painel vai direto para a conversa.
        avisarRota(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        avisarRota(intent);
    }

    private void avisarRota(Intent intent) {
        String rota = intent == null ? null : intent.getStringExtra(EXTRA_ROTA);
        if (rota == null || rota.isEmpty()) return;
        intent.removeExtra(EXTRA_ROTA);
        JSObject dados = new JSObject();
        dados.put("rota", rota);
        // Guardado até o painel estar pronto para ouvir.
        notifyListeners("abrirRota", dados, true);
    }

    // A pessoa entrou no painel: o balão some e o "x" deixa de valer.
    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        telaVisivel = true;
        balaoFechado = false;
        getActivity().runOnUiThread(AppOverlayPlugin::atualizarBalao);
    }

    // A pessoa saiu para outro app: o balão aparece.
    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        telaVisivel = false;
        getActivity().runOnUiThread(AppOverlayPlugin::atualizarBalao);
    }

    // App fechado pela pessoa: o balão sai junto.
    @Override
    protected void handleOnDestroy() {
        if (getActivity() != null && getActivity().isFinishing()) {
            balaoPedido = false;
            esconderOverlay();
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        JSObject resposta = new JSObject();
        resposta.put("isSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.M);
        call.resolve(resposta);
    }

    @PluginMethod
    public void hasPermission(PluginCall call) {
        JSObject resposta = new JSObject();
        resposta.put("granted", podeSobrepor(getContext()));
        call.resolve(resposta);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (podeSobrepor(getContext())) {
            JSObject resposta = new JSObject();
            resposta.put("granted", true);
            call.resolve(resposta);
            return;
        }

        Intent intent = new Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:" + getContext().getPackageName())
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);

        JSObject resposta = new JSObject();
        resposta.put("openedSettings", true);
        call.resolve(resposta);
    }

    // O painel pede o balão (a permissão foi dada). Ele só é desenhado quando o painel sai da tela.
    @PluginMethod
    public void showOverlay(PluginCall call) {
        if (!podeSobrepor(getContext())) {
            call.reject("Permissao de sobreposicao nao concedida.");
            return;
        }

        balaoPedido = true;
        getActivity().runOnUiThread(AppOverlayPlugin::atualizarBalao);
        call.resolve();
    }

    @PluginMethod
    public void hideOverlay(PluginCall call) {
        balaoPedido = false;
        getActivity().runOnUiThread(AppOverlayPlugin::atualizarBalao);
        call.resolve();
    }

    // Android 13 em diante pede a permissão de notificação; nos anteriores ela já vem dada.
    @PluginMethod
    public void pedirNotificacoes(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && getPermissionState("notificacoes") != PermissionState.GRANTED) {
            requestPermissionForAlias("notificacoes", call, "aposPedirNotificacoes");
            return;
        }
        aposPedirNotificacoes(call);
    }

    @PermissionCallback
    private void aposPedirNotificacoes(PluginCall call) {
        JSObject resposta = new JSObject();
        resposta.put("granted", podeNotificar(getContext()));
        call.resolve(resposta);
    }

    // Aviso comum do sistema: mensagem nova no WhatsApp da agência. Tocar nele abre o painel na conversa.
    @PluginMethod
    public void notificar(PluginCall call) {
        Context contexto = getContext();
        JSObject resposta = new JSObject();
        Intent abrir = contexto.getPackageManager().getLaunchIntentForPackage(contexto.getPackageName());
        if (!podeNotificar(contexto) || abrir == null) {
            resposta.put("mostrada", false);
            call.resolve(resposta);
            return;
        }

        String texto = call.getString("texto", "");
        int numero = PRIMEIRO_AVISO + Math.abs(call.getInt("numero", 0) % 1000);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel canal = new NotificationChannel(CANAL_MENSAGENS, "Mensagens do WhatsApp", NotificationManager.IMPORTANCE_HIGH);
            canal.setDescription("Mensagens novas dos clientes no WhatsApp da agência");
            NotificationManager gerente = contexto.getSystemService(NotificationManager.class);
            if (gerente != null) gerente.createNotificationChannel(canal);
        }
        abrir.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        abrir.putExtra(EXTRA_ROTA, call.getString("rota", ""));
        PendingIntent aoTocar = PendingIntent.getActivity(contexto, numero, abrir, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder aviso = new NotificationCompat.Builder(contexto, CANAL_MENSAGENS)
            .setSmallIcon(R.drawable.moto_flutuante)
            .setContentTitle(call.getString("titulo", "MIL-LIN"))
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setContentIntent(aoTocar);
        try {
            NotificationManagerCompat.from(contexto).notify(numero, aviso.build());
            resposta.put("mostrada", true);
        } catch (SecurityException semPermissao) {
            resposta.put("mostrada", false);
        }
        call.resolve(resposta);
    }

    private static boolean podeNotificar(Context contexto) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && ContextCompat.checkSelfPermission(contexto, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(contexto).areNotificationsEnabled();
    }

    private static boolean podeSobrepor(Context contexto) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(contexto);
    }

    // Uma regra só: o painel pediu, a pessoa não fechou, o painel está fora da tela e a permissão foi dada.
    private static void atualizarBalao() {
        Context contexto = contextoDoApp;
        boolean mostrar = balaoPedido && !balaoFechado && !telaVisivel && contexto != null && podeSobrepor(contexto);
        try {
            if (!mostrar) {
                esconderOverlay();
            } else if (overlayView == null) {
                criarOverlay(contexto);
            }
        } catch (Exception ignored) {
        }
    }

    private static void criarOverlay(Context contexto) {
        windowManager = (WindowManager) contexto.getSystemService(Context.WINDOW_SERVICE);
        final float densidade = contexto.getResources().getDisplayMetrics().density;
        int lado = Math.round(64 * densidade);
        int bola = Math.round(56 * densidade);
        int areaDoX = Math.round(30 * densidade);

        FrameLayout caixa = new FrameLayout(contexto);

        // Bola preta com a moto branca: tocar volta ao painel, arrastar muda o balão de lugar.
        ImageView moto = new ImageView(contexto);
        GradientDrawable fundo = new GradientDrawable();
        fundo.setShape(GradientDrawable.OVAL);
        fundo.setColor(Color.parseColor("#0E0E10"));
        fundo.setStroke(Math.max(2, Math.round(1.5f * densidade)), Color.WHITE);
        moto.setBackground(fundo);
        moto.setImageResource(R.drawable.moto_flutuante);
        moto.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int folga = Math.round(11 * densidade);
        moto.setPadding(folga, folga, folga, folga);
        moto.setContentDescription("Voltar para o painel MIL-LIN");
        moto.setOnTouchListener(AppOverlayPlugin::moverOuAbrirApp);
        caixa.addView(moto, new FrameLayout.LayoutParams(bola, bola, Gravity.BOTTOM | Gravity.START));

        // "x" no canto de cima: fecha o balão.
        View fechar = new View(contexto) {
            private final Paint tinta = new Paint(Paint.ANTI_ALIAS_FLAG);

            @Override
            protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                float raio = 12 * densidade;
                float centroX = getWidth() - raio;
                float centroY = raio;
                tinta.setStyle(Paint.Style.FILL);
                tinta.setColor(Color.WHITE);
                canvas.drawCircle(centroX, centroY, raio, tinta);
                tinta.setStyle(Paint.Style.STROKE);
                tinta.setStrokeCap(Paint.Cap.ROUND);
                tinta.setColor(Color.parseColor("#0E0E10"));
                tinta.setStrokeWidth(1.5f * densidade);
                canvas.drawCircle(centroX, centroY, raio - 0.75f * densidade, tinta);
                tinta.setStrokeWidth(2f * densidade);
                float braco = 4.2f * densidade;
                canvas.drawLine(centroX - braco, centroY - braco, centroX + braco, centroY + braco, tinta);
                canvas.drawLine(centroX + braco, centroY - braco, centroX - braco, centroY + braco, tinta);
            }
        };
        fechar.setContentDescription("Fechar");
        fechar.setOnClickListener((view) -> {
            // Fechado pela pessoa: volta quando ela entrar no painel e sair para outro app de novo.
            balaoFechado = true;
            esconderOverlay();
        });
        caixa.addView(fechar, new FrameLayout.LayoutParams(areaDoX, areaDoX, Gravity.TOP | Gravity.END));

        int tipoJanela = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        overlayParams = new WindowManager.LayoutParams(
            lado,
            lado,
            tipoJanela,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        );
        overlayParams.gravity = Gravity.TOP | Gravity.START;
        // Lugar de origem (canto de cima, à esquerda) ou onde a pessoa deixou.
        overlayParams.x = balaoX != SEM_LUGAR ? balaoX : Math.round(8 * densidade);
        overlayParams.y = balaoY != SEM_LUGAR ? balaoY : Math.round(120 * densidade);
        manterNaTela(contexto);

        overlayView = caixa;
        windowManager.addView(overlayView, overlayParams);
    }

    private static void manterNaTela(Context contexto) {
        DisplayMetrics tela = contexto.getResources().getDisplayMetrics();
        int maximoX = Math.max(0, tela.widthPixels - overlayParams.width);
        int maximoY = Math.max(0, tela.heightPixels - overlayParams.height);
        overlayParams.x = Math.max(0, Math.min(overlayParams.x, maximoX));
        overlayParams.y = Math.max(0, Math.min(overlayParams.y, maximoY));
    }

    private static boolean moverOuAbrirApp(View view, MotionEvent event) {
        if (overlayParams == null || overlayView == null || windowManager == null) return false;

        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                initialX = overlayParams.x;
                initialY = overlayParams.y;
                initialTouchX = event.getRawX();
                initialTouchY = event.getRawY();
                arrastando = false;
                return true;
            case MotionEvent.ACTION_MOVE: {
                float deslocamentoX = event.getRawX() - initialTouchX;
                float deslocamentoY = event.getRawY() - initialTouchY;
                int folgaDoToque = ViewConfiguration.get(view.getContext()).getScaledTouchSlop();
                if (!arrastando && Math.abs(deslocamentoX) < folgaDoToque && Math.abs(deslocamentoY) < folgaDoToque) return true;
                arrastando = true;
                overlayParams.x = initialX + (int) deslocamentoX;
                overlayParams.y = initialY + (int) deslocamentoY;
                manterNaTela(view.getContext());
                windowManager.updateViewLayout(overlayView, overlayParams);
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (arrastando) {
                    // Fica onde a pessoa deixou, até o app ser fechado e aberto de novo.
                    balaoX = overlayParams.x;
                    balaoY = overlayParams.y;
                } else if (event.getActionMasked() == MotionEvent.ACTION_UP) {
                    abrirApp(view.getContext());
                }
                arrastando = false;
                return true;
            default:
                return false;
        }
    }

    private static void abrirApp(Context contexto) {
        Intent intent = contexto.getPackageManager().getLaunchIntentForPackage(contexto.getPackageName());
        if (intent == null) return;

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        try {
            contexto.startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private static void esconderOverlay() {
        if (windowManager != null && overlayView != null) {
            try {
                windowManager.removeView(overlayView);
            } catch (Exception ignored) {
            }
        }
        overlayView = null;
    }
}
