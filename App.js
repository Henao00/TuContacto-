import React, { useState, useEffect, useMemo, createContext, useContext, useRef } from 'react';
import { View, FlatList, Appearance, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { Provider as PaperProvider, Button, TextInput, Avatar, Card, Text, IconButton, DefaultTheme, DarkTheme, Appbar, Searchbar, List, Portal, Dialog, ActivityIndicator } from 'react-native-paper';
import { NavigationContainer, DefaultTheme as NavLight, DarkTheme as NavDark } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { auth, db } from './firebaseConfig';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut as firebaseSignOut, onAuthStateChanged } from 'firebase/auth';
import { collection, addDoc, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';

const AuthContext = createContext();
const Stack = createStackNavigator();
const ADMIN_EMAIL = 'admin@admin.com';

// ---- LOGIN Y REGISTRO ----
function LoginScreen({ navigation }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [cedula, setCedula] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const { setUser, theme } = useContext(AuthContext);

  const handleAuth = async () => {
    setLoading(true);
    try {
      if (isLogin) {
        const u = await signInWithEmailAndPassword(auth, email, password);
        const docSnap = await getDoc(doc(db, 'users', u.user.uid));
        if (docSnap.exists()) setUser({ ...docSnap.data(), uid: u.user.uid });
      } else {
        if(!cedula || !name) return Alert.alert('Completa todos los campos');
        const reg = await createUserWithEmailAndPassword(auth, email, password);
        const role = email === ADMIN_EMAIL ? 'admin' : 'user';
        await setDoc(doc(db, 'users', reg.user.uid), {
          cedula, name, email, role, bloqueado: false, contactos: [],
          solicitudesPendientes: [], solicitudesEnviadas: []
        });
        setUser({ cedula, name, email, role, uid: reg.user.uid, bloqueado: false, contactos: [], solicitudesPendientes: [], solicitudesEnviadas: [] });
      }
    } catch (e) {
      Alert.alert('Error', e.message);
    }
    setLoading(false);
  };

  if (loading) return (
    <View style={{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:theme==='dark'?'#222':'#fff'}}>
      <ActivityIndicator animating size="large" />
      <Text style={{marginTop:10}}>Cargando...</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 25, backgroundColor:theme==='dark'?'#222':'#fff' }}>
      <Text style={{ fontSize: 28, textAlign: 'center', marginBottom: 18, color: theme==='dark'?'#fff':'#222' }}>{isLogin ? 'Iniciar sesión' : 'Registrarse'}</Text>
      {!isLogin && (<>
        <TextInput label="Cédula" value={cedula} onChangeText={setCedula} style={{ marginBottom: 10 }} theme={{ colors: {background: theme==='dark'?'#333':'#fff'} }}/>
        <TextInput label="Nombre" value={name} onChangeText={setName} style={{ marginBottom: 10 }} theme={{ colors: {background: theme==='dark'?'#333':'#fff'} }}/>
      </>)}
      <TextInput label="Email" value={email} onChangeText={setEmail} autoCapitalize='none' keyboardType="email-address" style={{ marginBottom: 10 }} theme={{ colors: {background: theme==='dark'?'#333':'#fff'} }}/>
      <TextInput label="Contraseña" value={password} onChangeText={setPassword} secureTextEntry={!showPwd} right={<TextInput.Icon icon={showPwd ? 'eye-off' : 'eye'} onPress={() => setShowPwd(!showPwd)} />} style={{ marginBottom: 18 }} theme={{ colors: {background: theme==='dark'?'#333':'#fff'} }}/>
      <Button loading={loading} mode="contained" onPress={handleAuth} icon={isLogin ? "login" : "account-plus"}>{isLogin ? 'Entrar' : 'Registrarse'}</Button>
      <Button mode="text" onPress={() => setIsLogin(v => !v)} style={{ marginTop: 20 }}>
        {isLogin ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Inicia sesión'}
      </Button>
    </View>
  );
}

// ---- CONTACTOS Y EDICIÓN DE PERFIL ----
function ContactosScreen({ navigation }) {
  const { user, signOut, theme, toggleTheme } = useContext(AuthContext);
  const [contactos, setContactos] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [modalForm, setModalForm] = useState(false);
  const [modalElim, setModalElim] = useState(null);

  const [solicitudesPendientes, setSolicitudesPendientes] = useState([]);
  const [solicitudesEnviadas, setSolicitudesEnviadas] = useState([]);

  // Edición de perfil
  const [modalEdit, setModalEdit] = useState(false);
  const [editData, setEditData] = useState({ cedula: '', name: '', email: '' });

  // Agregar contacto
  const [busquedaAdd, setBusquedaAdd] = useState('');
  const [resultadoBusqueda, setResultadoBusqueda] = useState(null);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
      const d = docSnap.data();
      setContactos(d?.contactos || []);
      setSolicitudesPendientes(d?.solicitudesPendientes || []);
      setSolicitudesEnviadas(d?.solicitudesEnviadas || []);
      setEditData({ cedula: d.cedula, name: d.name, email: d.email });
    });
    return unsub;
  }, [user]);

  useEffect(() => {
    if (!user) return;
    getDocs(collection(db, "users")).then(snapshot => {
      let users = [];
      snapshot.forEach(docSnap => {
        if (docSnap.id !== user.uid && !!docSnap.data().cedula)
          users.push({ ...docSnap.data(), uid: docSnap.id });
      });
      setAllUsers(users);
    });
  }, [modalForm, user]);

  // ---- Solicitudes ----
  const enviarSolicitud = async uidDestino => {
    if (contactos.includes(uidDestino)) return Alert.alert("Ya tienes este contacto");
    if (solicitudesEnviadas.includes(uidDestino)) return Alert.alert("Solicitud ya enviada");
    if (uidDestino === user.uid) return Alert.alert("No puedes agregarte a ti mismo");
    await updateDoc(doc(db,'users',uidDestino), {
      solicitudesPendientes: arrayUnion(user.uid)
    });
    await updateDoc(doc(db,'users',user.uid), {
      solicitudesEnviadas: arrayUnion(uidDestino)
    });
    setModalForm(false); setBusquedaAdd(''); setResultadoBusqueda(null);
    Alert.alert("¡Solicitud enviada!");
  };

  const aceptarSolicitud = async uidSolicitante => {
    await updateDoc(doc(db,'users',user.uid), {
      contactos: arrayUnion(uidSolicitante),
      solicitudesPendientes: arrayRemove(uidSolicitante)
    });
    await updateDoc(doc(db,'users',uidSolicitante), {
      contactos: arrayUnion(user.uid),
      solicitudesEnviadas: arrayRemove(user.uid)
    });
  };

  const rechazarSolicitud = async uidSolicitante => {
    await updateDoc(doc(db,'users',user.uid), {
      solicitudesPendientes: arrayRemove(uidSolicitante)
    });
    await updateDoc(doc(db,'users',uidSolicitante), {
      solicitudesEnviadas: arrayRemove(user.uid)
    });
  };

  const eliminarContacto = async uid => {
    const userRef = doc(db, 'users', user.uid);
    const docSnap = await getDoc(userRef);
    let nextCont = docSnap.data().contactos.filter(c => c !== uid);
    await updateDoc(userRef, { contactos: nextCont });
    setModalElim(null);
  };

  const filtro = busqueda.toLowerCase();
  const contactosFiltrados = contactos.filter(c =>
    allUsers.find(u =>
      u.uid === c && (
        u.cedula?.toLowerCase().includes(filtro) ||
        u.name?.toLowerCase().includes(filtro) ||
        u.email?.toLowerCase().includes(filtro)
      )
    )
  );

  const buscarPersona = () => {
    const input = busquedaAdd.trim().toLowerCase();
    const userFound = allUsers.find(u =>
      u.cedula?.toLowerCase() === input ||
      u.email?.toLowerCase() === input
    );
    setResultadoBusqueda(userFound || null);
  };

  return (
    <>
      <Appbar.Header style={{backgroundColor: theme==='dark'?'#191933':'#fff'}}>
        <Appbar.Content title="Mis contactos" titleStyle={{color: theme==='dark'?'#fff':'#222'}}/>
        <Appbar.Action icon={theme === 'dark' ? "weather-sunny" : "moon-waning-crescent"} onPress={toggleTheme} />
        <Appbar.Action icon="logout" onPress={signOut} />
      </Appbar.Header>
      <View style={{ flex: 1, padding: 15, backgroundColor: theme === 'dark' ? '#222' : '#f5f5f5' }}>
        <Button icon="account-edit" onPress={() => setModalEdit(true)} mode="contained" style={{
          alignSelf: 'flex-end', marginVertical: 10, backgroundColor: theme==='dark'?'#643be9':'#6c38e2'
        }}>Editar perfil</Button>
        <Searchbar placeholder="Buscar por cédula/nombre/email" value={busqueda} onChangeText={setBusqueda} style={{ marginBottom: 10, backgroundColor: theme==='dark'?'#191933':'#eee', color: theme==='dark'?'#fff':'#222' }} inputStyle={{color: theme==='dark'?'#fff':'#222'}}/>

        {solicitudesPendientes.length > 0 && (
          <View style={{marginBottom:24}}>
          <Text style={{fontWeight:'bold',color: theme==='dark'?'#fff':'#444',marginBottom:6}}>Solicitudes recibidas:</Text>
          {solicitudesPendientes.map(uid => {
            const found = allUsers.find(u=>u.uid===uid);
            if(!found) return null;
            return (
              <Card key={uid} style={{marginBottom:5,backgroundColor:theme==='dark'?'#232347':'#fff'}}>
                <Card.Title
                  title={found.cedula+" - "+found.name}
                  subtitle={found.email}
                  left={p=><Avatar.Text {...p} label={found.name?.slice(0,2)||'?'} style={{backgroundColor:theme==='dark'?'#2d2d5c':'#6200ea'}}/>}
                />
                <Card.Actions>
                  <Button mode="contained" style={{backgroundColor:'#43a047'}} onPress={()=>aceptarSolicitud(uid)}>Aceptar</Button>
                  <Button mode="outlined" style={{marginLeft:10}} onPress={()=>rechazarSolicitud(uid)}>Rechazar</Button>
                </Card.Actions>
              </Card>
            );
          })}
          </View>
        )}

        <FlatList
          data={contactosFiltrados}
          keyExtractor={c => c}
          renderItem={({ item }) => {
            let found = allUsers.find(u => u.uid === item);
            if (!found) return null;
            return (
              <Card style={{ marginBottom: 9, backgroundColor: theme==='dark'?'#232347':'#fff'}}>
                <Card.Title
                  title={found.cedula + " - " + found.name}
                  subtitle={found.email}
                  titleStyle={{color: theme==='dark'?'#fff':'#222'}}
                  subtitleStyle={{color: theme==='dark'?'#bfcfff':'#666'}}
                  left={p => <Avatar.Text {...p} label={found.name?.slice(0, 2) || '?'} style={{backgroundColor:theme==='dark'?'#2d2d5c':'#6200ea'}} />}
                  right={p => (
                    <View style={{ flexDirection: 'row' }}>
                      <IconButton {...p} icon="message" onPress={() => navigation.navigate('Chat', { other: found, user })} />
                      <IconButton {...p} icon="delete" onPress={() => setModalElim(item)} />
                    </View>
                  )}
                />
              </Card>
            );
          }}
          ListEmptyComponent={<List.Item title="No hay contactos agregados..." titleStyle={{color: theme==='dark'?'#ccc':'#666'}} />}
        />
        <Button mode="contained" onPress={() => setModalForm(true)} icon="plus" style={{ marginTop: 10, backgroundColor: theme==='dark'?'#643be9':'#6c38e2' }}>Agregar contacto</Button>
      </View>
      <Portal>
        <Dialog visible={modalEdit} onDismiss={() => setModalEdit(false)} style={{backgroundColor: theme==='dark'?'#181827':'#fff'}}>
          <Dialog.Title style={{color:theme==='dark'?'#fff':'#222'}}>Editar información</Dialog.Title>
          <Dialog.Content>
            <TextInput label="Cédula" value={editData.cedula} onChangeText={c => setEditData(e => ({ ...e, cedula: c }))} style={{ marginBottom: 10 }} theme={{ colors: { background: theme==='dark'?'#222':'#fff', text: theme==='dark'?'#fff':'#222' }}}/>
            <TextInput label="Nombre" value={editData.name} onChangeText={n => setEditData(e => ({ ...e, name: n }))} style={{ marginBottom: 10 }} theme={{ colors: { background: theme==='dark'?'#222':'#fff', text: theme==='dark'?'#fff':'#222' }}}/>
            <TextInput label="Email" value={editData.email} onChangeText={e => setEditData(ed => ({ ...ed, email: e }))} style={{ marginBottom: 10 }} keyboardType="email-address" theme={{ colors: { background: theme==='dark'?'#222':'#fff', text: theme==='dark'?'#fff':'#222' }}}/>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setModalEdit(false)}>Cancelar</Button>
            <Button onPress={async () => { await updateDoc(doc(db, 'users', user.uid), editData); setModalEdit(false); Alert.alert('Datos actualizados');}}>Guardar</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Portal>
        <Dialog visible={modalForm} onDismiss={() => {setModalForm(false); setBusquedaAdd(''); setResultadoBusqueda(null);}} style={{backgroundColor: theme==='dark'?'#181827':'#fff'}}>
          <Dialog.Title style={{color: theme==='dark'?'#fff':'#222'}}>Agregar contacto</Dialog.Title>
          <Dialog.Content>
            <TextInput placeholder="Buscar por cédula o email" value={busquedaAdd} onChangeText={text => { setBusquedaAdd(text); setResultadoBusqueda(null); }} onSubmitEditing={buscarPersona} right={<TextInput.Icon icon="magnify" onPress={buscarPersona} />} style={{marginBottom:8}} theme={{ colors: {background:theme==='dark'?'#222':'#f5f5f5', text: theme==='dark'?'#fff':'#222'} }} placeholderTextColor={theme==='dark'?'#aaa':'#888'}/>
            {resultadoBusqueda ? (
              <>
                <List.Item title={resultadoBusqueda.cedula + " - " + resultadoBusqueda.name} description={resultadoBusqueda.email} titleStyle={{color: theme==='dark'?'#fff':'#222'}} descriptionStyle={{color:theme==='dark'?'#bfcfff':'#666'}} left={p => <Avatar.Text {...p} label={resultadoBusqueda.name?.slice(0,2)||'?'} style={{backgroundColor:theme==='dark'?'#2d2d5c':'#6200ea'}} />}/>
                <Button mode="contained" disabled={contactos.includes(resultadoBusqueda.uid) || solicitudesEnviadas.includes(resultadoBusqueda.uid) || resultadoBusqueda.uid===user.uid} onPress={() => enviarSolicitud(resultadoBusqueda.uid)} icon="send" style={{marginTop:8, backgroundColor:theme==='dark'?'#643be9':'#6c38e2'}}>{contactos.includes(resultadoBusqueda.uid) ? "Ya es tu contacto" : solicitudesEnviadas.includes(resultadoBusqueda.uid) ? "Solicitud enviada" : resultadoBusqueda.uid===user.uid ? "No puedes agregarte" : "Enviar solicitud"}</Button>
              </>
            ) : (busquedaAdd.length >= 4 && !resultadoBusqueda) && <Text style={{marginTop:10, fontStyle:'italic', color:theme==='dark'?'#bbb':'#999'}}>No se encontró usuario con esa cédula o email.</Text>}
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => {setModalForm(false);setBusquedaAdd('');setResultadoBusqueda(null);}} textColor={theme==='dark'?'#8ab4f8':undefined}>Cerrar</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
      <Portal>
        <Dialog visible={modalElim != null} onDismiss={() => setModalElim(null)}>
          <Dialog.Title>Confirmar</Dialog.Title>
          <Dialog.Content><Text>¿Deseas eliminar este contacto?</Text></Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setModalElim(null)}>No</Button>
            <Button onPress={() => eliminarContacto(modalElim)}>Sí</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

// ---- PANEL ADMIN ----
function AdminScreen({ navigation }) {
  const { signOut, theme, toggleTheme } = useContext(AuthContext);
  const [all, setAll] = useState([]);
  useEffect(() => {
    const q = collection(db, 'users');
    const unsub = onSnapshot(q, snapshot => {
      let lista = [];
      snapshot.forEach(d => lista.push({ ...d.data(), uid: d.id }));
      setAll(lista);
    });
    return unsub;
  }, []);
  const bloquear = async (uid, estado) => {
    await updateDoc(doc(db, 'users', uid), { bloqueado: estado });
  };
  const eliminar = async uid => {
    await deleteDoc(doc(db, 'users', uid));
  };
  return (
    <>
      <Appbar.Header style={{backgroundColor: theme==='dark'?'#191933':'#fff'}}>
        <Appbar.Content title="Admin: usuarios" titleStyle={{color: theme==='dark'?'#fff':'#222'}}/>
        <Appbar.Action icon={theme === 'dark' ? "weather-sunny" : "moon-waning-crescent"} onPress={toggleTheme} />
        <Appbar.Action icon="logout" onPress={signOut} />
      </Appbar.Header>
      <FlatList
        data={all}
        keyExtractor={u => u.uid}
        renderItem={({ item }) => (
          <Card style={{ margin: 8, opacity: item.bloqueado ? 0.5 : 1, backgroundColor: item.bloqueado ? '#2d2d5c' : (theme==='dark'?'#232347':'#fff') }}>
            <Card.Title
              title={item.cedula + " - " + item.name}
              subtitle={`${item.email} (${item.role})`}
              titleStyle={{color: theme==='dark'?'#fff':'#222'}}
              subtitleStyle={{color:theme==='dark'?'#bfcfff':'#666'}}
              left={p => <Avatar.Text {...p} label={item.name?.slice(0, 2) || '?'} style={{backgroundColor:theme==='dark'?'#3a206b':'#6200ea'}} />}
              right={p => (
                <View style={{ flexDirection: 'row' }}>
                  <IconButton {...p} icon={item.bloqueado ? "lock-open" : "lock"} onPress={() => bloquear(item.uid, !item.bloqueado)} />
                  <IconButton {...p} icon="delete" onPress={() => eliminar(item.uid)} />
                </View>
              )}
            />
          </Card>
        )}
      />
    </>
  );
}

// ---- CHAT ----
function ChatScreen({ route, navigation }) {
  const { user, other } = route.params;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const chatId = user.uid > other.uid ? user.uid + other.uid : other.uid + user.uid;
  const flatRef = useRef();
  const { theme } = useContext(AuthContext);
  useEffect(() => {
    const q = query(collection(db, 'chats', chatId, 'messages'), orderBy('createdAt', 'asc'));
    const unsub = onSnapshot(q, snap => {
      let arr = [];
      snap.forEach(doc => arr.push({ ...doc.data(), id: doc.id }));
      setMessages(arr);
    });
    return unsub;
  }, []);
  const send = async () => {
    if (!text.trim()) return;
    await addDoc(collection(db, 'chats', chatId, 'messages'), {
      text,
      author: user.uid,
      createdAt: serverTimestamp()
    });
    setText('');
    flatRef.current?.scrollToEnd();
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme==='dark'?'#222':'#fff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Appbar.Header style={{backgroundColor: theme==='dark'?'#191933':'#fff'}}>
        <Appbar.BackAction onPress={() => navigation.goBack()} />
        <Appbar.Content title={other.name+" ("+other.cedula+")"} titleStyle={{color: theme==='dark'?'#fff':'#222'}}/>
      </Appbar.Header>
      <FlatList
        ref={flatRef}
        data={messages}
        keyExtractor={(_, i) => i.toString()}
        renderItem={({ item }) => (
          <View style={{ alignSelf: item.author === user.uid ? 'flex-end' : 'flex-start', margin: 5, backgroundColor: item.author === user.uid ? '#5b8dfa' : (theme==='dark'?'#344055':'#dedede'), borderRadius: 8, padding: 7, maxWidth: '80%' }}>
            <Text style={{ color: theme==='dark'?'#fff':'#333' }}>{item.text}</Text>
          </View>
        )}
        style={{ flex: 1, minHeight: 270 }}
        onContentSizeChange={() => flatRef.current?.scrollToEnd()}
      />
      <View style={{
        flexDirection: 'row',
        padding: 10,
        backgroundColor: theme === 'dark' ? '#181827' : '#fff',
        borderTopWidth: 1,
        borderColor: theme === 'dark' ? '#232347' : '#eee'
      }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Mensaje..."
          style={{
            flex: 1,
            marginRight: 8,
            backgroundColor: theme === 'dark' ? '#222' : '#f2ecfa',
            color: theme === 'dark' ? '#fff' : '#21183c',
            borderRadius: 8
          }}
          underlineColor={theme === 'dark' ? '#643be9' : '#6c38e2'}
          placeholderTextColor={theme === 'dark' ? '#ccc' : '#9b88b6'}
          theme={{
            colors: {
              background: theme === 'dark' ? '#222' : '#f2ecfa',
              text: theme === 'dark' ? '#fff' : '#21183c',
              primary: theme === 'dark' ? '#b87fff' : '#6c38e2'
            }
          }}
          onSubmitEditing={send}
        />
        <Button
          onPress={send}
          mode="contained"
          icon="send"
          style={{
            alignSelf: "center",
            marginLeft: 3,
            backgroundColor: theme === 'dark' ? '#643be9' : '#6c38e2',
            opacity: text.trim() ? 1 : 0.5
          }}
          disabled={!text.trim()}
          labelStyle={{
            color: "#fff",
            fontWeight: "bold"
          }}
        >
          Enviar
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}

// ---- ROOT APP ----
export default function App() {
  const scheme = Appearance.getColorScheme();
  const [theme, setTheme] = useState(scheme || 'light');
  const [user, setUser] = useState(null);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async firebaseUser => {
      if (firebaseUser) {
        const docSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (docSnap.exists()) {
          setUser({ ...docSnap.data(), uid: firebaseUser.uid });
        }
      } else {
        setUser(null);
      }
    });
    return unsub;
  }, []);
  const authContext = useMemo(() => ({
    user,
    setUser,
    theme,
    toggleTheme: () => setTheme(t => t === 'dark' ? 'light' : 'dark'),
    signOut: () => { firebaseSignOut(auth); setUser(null);}
  }), [user, theme]);
  return (
    <AuthContext.Provider value={authContext}>
      <PaperProvider theme={theme === 'dark' ? DarkTheme : DefaultTheme}>
        <NavigationContainer theme={theme === 'dark' ? NavDark : NavLight}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            {user == null ? (
              <Stack.Screen name="Login" component={LoginScreen} />
            ) : user.role === 'admin' ? (
              <Stack.Screen name="Admin" component={AdminScreen} />
            ) : (
              <>
                <Stack.Screen name="Contactos" component={ContactosScreen} />
                <Stack.Screen name="Chat" component={ChatScreen} />
              </>
            )}
          </Stack.Navigator>
        </NavigationContainer>
      </PaperProvider>
    </AuthContext.Provider>
  );
}
