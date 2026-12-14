package app.mixingtech.monitor;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.util.Collections;

/** UDP cru para falar OSC com a mesa X-Air (porta 10024). A lógica fica em webapp/js/native-bridge.js. */
@CapacitorPlugin(name = "XairUdp")
public class XairUdpPlugin extends Plugin {
    private DatagramSocket socket;

    @Override
    public void load() {
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            bindToWifi();
        } catch (Exception e) { return; }
        Thread rx = new Thread(() -> {
            byte[] buf = new byte[65535];
            while (!socket.isClosed()) {
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    socket.receive(p);
                    JSObject ev = new JSObject();
                    ev.put("host", p.getAddress().getHostAddress());
                    ev.put("data", Base64.encodeToString(p.getData(), p.getOffset(), p.getLength(), Base64.NO_WRAP));
                    notifyListeners("packet", ev);
                } catch (Exception ignored) { }
            }
        }, "xair-udp-rx");
        rx.setDaemon(true);
        rx.start();
    }

    /** Wi-Fi da mesa costuma não ter internet: sem isso o Android pode mandar os pacotes pelos dados móveis. */
    private void bindToWifi() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities c = cm.getNetworkCapabilities(n);
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) { n.bindSocket(socket); return; }
            }
        } catch (Exception ignored) { }
    }

    @PluginMethod
    public void send(PluginCall call) {
        try {
            byte[] data = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            InetAddress host = InetAddress.getByName(call.getString("host"));
            socket.send(new DatagramPacket(data, data.length, host, call.getInt("port", 10024)));
            call.resolve();
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }

    @PluginMethod
    public void broadcastAddrs(PluginCall call) {
        JSArray out = new JSArray();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    if (ia.getBroadcast() != null) out.put(ia.getBroadcast().getHostAddress());
                }
            }
        } catch (Exception ignored) { }
        JSObject r = new JSObject();
        r.put("addrs", out);
        call.resolve(r);
    }
}
