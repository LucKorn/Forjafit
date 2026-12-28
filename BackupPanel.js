import React, { useRef, useState } from 'react';
import { Alert, Modal, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { FolderOpen, Share2, Upload, Cloud, X, RefreshCw, HardDrive } from 'lucide-react-native';
import { useThemeStyles } from './Theme';
import DriveBackupPanel from './DriveBackupPanel';
import { exportFullBackup, saveBackupToFolder, pickBackup, isCompleteBackup, mergeAppData,
  replaceFromBackup, exportPreviousBackup, enableAutomaticBackup, disableAutomaticBackup,
  syncAutomaticBackup } from './storage';

function Action({ icon: Icon, label, detail, primary, disabled, onPress }) {
  const {colors:COLORS,styles}=useThemeStyles(makeStyles);
  return (
    <TouchableOpacity style={[styles.action, primary && styles.primary, disabled && styles.disabled]} disabled={disabled} onPress={onPress}>
      <Icon size={21} color={primary ? '#fff' : COLORS.orange} />
      <View style={{flex:1}}>
        <Text style={[styles.actionText, primary && {color:'#fff'}]}>{label}</Text>
        {!!detail && <Text style={[styles.detail, primary && {color:'#fff'}]}>{detail}</Text>}
      </View>
    </TouchableOpacity>
  );
}

export default function BackupPanel({ visible, onClose, getData, awaitPending, onRestore, onRetryLocal,
  localError, autoConfig, autoError, onAutoConfig, onAutoError, driveConfig,driveError,onDriveConfig,onDriveError }) {
  const {colors:COLORS,styles}=useThemeStyles(makeStyles);
  const [busyLabel,setBusyLabel] = useState('');
  const [pending,setPending] = useState(null);
  const guard = useRef(false);

  const run = async (label, operation, auto = false) => {
    if (guard.current) return;
    guard.current = true;
    setBusyLabel(label);
    try {
      await awaitPending();
      await operation();
    } catch (e) {
      const message = e?.message || 'Não foi possível concluir a operação.';
      if (auto) onAutoError(message);
      Alert.alert('Backup ForjaFit', message);
    } finally {
      guard.current = false;
      setBusyLabel('');
    }
  };

  const close = () => {
    if (guard.current) return;
    setPending(null);
    onClose();
  };

  const restore = (replace) => run('Restaurando dados…', async () => {
    const next = replace ? replaceFromBackup(pending) : mergeAppData(getData(), pending);
    await onRestore(next);
    setPending(null);
    Alert.alert('Backup restaurado', 'Dados salvos no aparelho. Uma cópia anterior à restauração foi preservada.');
  });

  const summary = getData();
  const busy = !!busyLabel;
  const lastSaved = autoConfig?.lastSaved ? new Date(autoConfig.lastSaved).toLocaleString('pt-BR') : 'Ainda não realizada';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title}>Backup e restauração</Text>
          <TouchableOpacity onPress={close} disabled={busy} accessibilityLabel="Fechar backup"><X size={24} color={COLORS.text} /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <Text style={styles.section}>SEUS DADOS</Text>
            <View style={styles.stats}>
              {[['Fichas',summary.workouts?.length || 0],['Sessões',summary.history?.length || 0],['Medidas',summary.bodyHistory?.length || 0]].map(([label,count]) => (
                <View key={label} style={styles.stat}><Text style={styles.count}>{count}</Text><Text style={styles.detail}>{label}</Text></View>
              ))}
            </View>
            <Text style={styles.note}>Inclui séries, cargas, tempos, calorias registradas, percursos GPS, perfil e configurações.</Text>
            {!!localError && <>
              <Text style={styles.warning}>{localError}</Text>
              <Action icon={HardDrive} label="Tentar salvar no aparelho" disabled={busy} onPress={() => run('Salvando…', async () => { if (await onRetryLocal()) Alert.alert('Dados salvos','A gravação local foi concluída.'); })} />
            </>}
          </View>
          {busy && <View style={styles.progress}><ActivityIndicator color={COLORS.orange} /><Text style={styles.note}>{busyLabel}</Text></View>}
          {pending ? (
            <View style={styles.card}>
              <Text style={styles.heading}>Conferir arquivo</Text>
              {pending.legacySource&&<Text style={styles.note}>Backup convertido da versão GS + HTML. Mesclar preserva seus dados Android e importa o histórico; substituir também aplica as fichas, ordem e metas antigas.</Text>}
              <Text style={styles.note}>{pending.workouts.length} fichas • {pending.history?.length || 0} sessões • {pending.bodyHistory?.length || 0} medidas</Text>
              {!isCompleteBackup(pending) && <Text style={styles.warning}>Este arquivo contém dados parciais. Só é possível mesclar.</Text>}
              <Action icon={Upload} primary label="Mesclar com meus dados" detail="Mantém o histórico e evita sessões duplicadas pelo ID. Fichas com o mesmo ID recebem os dados importados." disabled={busy} onPress={() => restore(false)} />
              {isCompleteBackup(pending) && <Action icon={RefreshCw} label="Substituir pelos dados do arquivo" detail="Remove do app os registros locais ausentes no backup." disabled={busy} onPress={() => Alert.alert('Substituir todos os dados?', 'Uma cópia dos dados atuais será guardada no aparelho antes de restaurar.', [{text:'Cancelar',style:'cancel'},{text:'Substituir',style:'destructive',onPress:() => restore(true)}])} />}
              <TouchableOpacity disabled={busy} onPress={() => setPending(null)}><Text style={styles.link}>Cancelar restauração</Text></TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.heading}>Exportar ou restaurar</Text>
                <Action icon={FolderOpen} primary label="Salvar arquivo em pasta" detail="Escolha uma pasta do Android para guardar seu JSON." disabled={busy} onPress={() => run('Exportando arquivo…',async () => { if (await saveBackupToFolder(getData())) Alert.alert('Arquivo salvo','Backup criado e conferido na pasta escolhida.'); })} />
                <Action icon={Share2} label="Compartilhar / Google Drive" detail="Escolha o Drive ou outro aplicativo no menu do Android." disabled={busy} onPress={() => run('Preparando arquivo…',() => exportFullBackup(getData()))} />
                <Action icon={Upload} label="Restaurar arquivo JSON" detail="Selecione um backup Android ou GS + HTML do aparelho ou do Drive." disabled={busy} onPress={() => run('Lendo arquivo…',async () => { const file = await pickBackup(); if (file) setPending(file); })} />
                <Action icon={HardDrive} label="Compartilhar cópia anterior" detail="Dados guardados antes da última restauração." disabled={busy} onPress={() => run('Preparando cópia…',exportPreviousBackup)} />
              </View>
              <DriveBackupPanel config={driveConfig} error={driveError} onConfig={onDriveConfig} onError={onDriveError} getData={getData} awaitPending={awaitPending} onPick={setPending} disabled={busy}/>
              <View style={styles.card}>
                <View style={styles.statusRow}><Cloud size={20} color={COLORS.orange}/><Text style={[styles.heading,{flex:1}]}>Backup automático em pasta</Text><Text style={{color:autoConfig ? COLORS.green : COLORS.textMuted,fontWeight:'700'}}>{autoConfig?'ATIVO':'INATIVO'}</Text></View>
                <Text style={styles.note}>Ao salvar alterações, o ForjaFit atualiza uma das duas cópias na pasta autorizada. Alternativa local ao backup Google Drive.</Text>
                {!!autoConfig && <Text style={styles.note}>Última cópia confirmada: {lastSaved}</Text>}
                {!!autoError && <Text style={styles.warning}>{autoError}</Text>}
                <Action icon={FolderOpen} label={autoConfig?'Trocar pasta':'Ativar backup automático'} detail="As cópias anteriores não serão apagadas." disabled={busy} onPress={() => run('Configurando pasta…',async () => {
                  const config = await enableAutomaticBackup(getData());
                  if (config) { onAutoConfig(config); onAutoError(''); Alert.alert('Backup automático ativo','Primeira cópia criada e conferida na pasta escolhida.'); }
                },true)} />
                {!!autoConfig && <>
                  <Action icon={RefreshCw} label="Atualizar cópia agora" disabled={busy} onPress={() => run('Atualizando cópia…',async () => {
                    const next = await syncAutomaticBackup(getData());
                    onAutoConfig(next); onAutoError('');
                    if(next) Alert.alert('Cópia atualizada','Arquivo conferido na pasta autorizada.');
                  },true)} />
                  <TouchableOpacity disabled={busy} onPress={() => run('Desativando…',async () => { await disableAutomaticBackup(); onAutoConfig(null); onAutoError(''); },true)}><Text style={styles.link}>Desativar backup automático</Text></TouchableOpacity>
                </>}
              </View>
              <Text style={styles.note}>O JSON contém informações pessoais, inclusive medidas e localizações GPS. Guarde em local privado. Para ter cópia fora do celular, compartilhe com sua conta Google Drive.</Text>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = COLORS => StyleSheet.create({
  safe:{flex:1,backgroundColor:COLORS.bg}, header:{paddingHorizontal:18,paddingVertical:16,flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderBottomWidth:1,borderColor:COLORS.border},
  title:{color:COLORS.text,fontSize:20,fontWeight:'800'},content:{padding:16,gap:14,paddingBottom:38},
  card:{backgroundColor:COLORS.card,borderWidth:1,borderColor:COLORS.border,borderRadius:15,padding:14,gap:10},section:{color:COLORS.textMuted,fontSize:11,fontWeight:'800',letterSpacing:0.7},
  heading:{color:COLORS.text,fontSize:16,fontWeight:'800'},stats:{flexDirection:'row',gap:8},stat:{flex:1,backgroundColor:COLORS.cardElevated,padding:11,borderRadius:10},count:{color:COLORS.orange,fontSize:24,fontWeight:'900'},
  note:{color:COLORS.textSecondary,fontSize:12,lineHeight:18},detail:{color:COLORS.textSecondary,fontSize:12,lineHeight:17},action:{flexDirection:'row',alignItems:'center',gap:12,padding:12,borderWidth:1,borderColor:COLORS.borderLight,borderRadius:10},primary:{backgroundColor:COLORS.orange,borderColor:COLORS.orange},actionText:{color:COLORS.text,fontSize:14,fontWeight:'800'},disabled:{opacity:0.45},warning:{color:COLORS.amber,fontSize:12,lineHeight:18},link:{color:COLORS.orange,fontSize:13,fontWeight:'700',paddingVertical:8,textAlign:'center'},progress:{flexDirection:'row',alignItems:'center',gap:10,padding:10},statusRow:{flexDirection:'row',alignItems:'center',gap:8}
});
